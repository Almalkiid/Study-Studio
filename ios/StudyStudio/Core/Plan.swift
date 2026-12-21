import Foundation

// MARK: Built-in courses

/// The original Statistics and Physics courses that ship with the app (generated from the web app's sources).
public enum BuiltIn {
    public static let ids = ["statistics", "physics"]

    public struct Course: Decodable, Sendable {
        public var bank: Bank
        public var pack: Pack
    }

    public static let courses: [String: Course] = {
        (try? JSONDecoder().decode([String: Course].self, from: Data(builtInCoursesJSON.utf8))) ?? [:]
    }()

    private static let questions: [String: Question] = {
        var out: [String: Question] = [:]
        for id in ids { for q in courses[id]?.bank.questions ?? [] where out[q.id] == nil { out[q.id] = q } }
        return out
    }()

    static func question(_ id: String) -> Question? { questions[id] }
    public static func isBuiltIn(_ subject: String) -> Bool { ids.contains(subject) }
}

// MARK: Prerequisites

/// Hand-authored links between stable lesson ids. A book's reading order alone is not evidence of a prerequisite.
private let prerequisites: [String: [String]] = [
    "statistics/1/2": ["statistics/1/1"], "statistics/2/1": ["statistics/1/3"], "statistics/2/2": ["statistics/2/1"],
    "statistics/2/3": ["statistics/1/3"], "physics/1/2": ["physics/1/1"], "physics/1/3": ["physics/1/2"],
    "physics/2/2": ["physics/2/1", "physics/1/3"], "physics/2/3": ["physics/2/1"],
]

public func lessonId(_ topic: TopicPack) -> String {
    guard let id = topic.cards.first?.id else { return "" }
    return id.components(separatedBy: "/").prefix(3).joined(separator: "/")
}

func foundationIds(_ subject: String, _ topic: TopicPack) -> [String] {
    BuiltIn.isBuiltIn(subject) ? prerequisites[lessonId(topic)] ?? [] : []
}

private func topicKey(_ unit: String?, _ topic: String) -> String { JS.array([.opt(unit), .string(topic)]).text }

public final class GraphNode {
    public let lesson: TopicPack
    public let progress: ConceptProgress
    /// Its unit was passed with a skip test and the lesson was never taken, so nothing suggests it.
    public let skipped: Bool
    public internal(set) var parents: [GraphNode] = []
    public internal(set) var children: [GraphNode] = []
    public internal(set) var custom: [GraphNode] = []
    public internal(set) var conflicts: [GraphNode] = []

    init(lesson: TopicPack, progress: ConceptProgress, skipped: Bool) {
        self.lesson = lesson; self.progress = progress; self.skipped = skipped
    }

    /// Every topic this one builds on, nearest first
    var ancestors: [GraphNode] {
        var seen = parents
        var i = 0
        while i < seen.count {
            for p in seen[i].parents where !seen.contains(where: { $0 === p }) { seen.append(p) }
            i += 1
        }
        return seen
    }
}

func linkProblem(_ node: GraphNode, _ parent: GraphNode) -> String? {
    if node === parent { return "A topic cannot be its own prerequisite." }
    if node.parents.contains(where: { $0 === parent }) { return "These topics are already linked." }
    if parent.ancestors.contains(where: { $0 === node }) {
        return "This link would create a cycle. The prerequisite already depends on this topic."
    }
    return nil
}

private func connect(_ node: GraphNode, _ parent: GraphNode) {
    node.parents.append(parent)
    parent.children.append(node)
}

public struct KnowledgeGraph {
    public let nodes: [GraphNode]
    private let byTopic: [String: GraphNode]

    /// The weakest unmet topic this one builds on. Misses come before unknown foundations.
    public func foundation(_ topic: TopicPack) -> GraphNode? {
        guard let node = byTopic[topicKey(topic.unit, topic.topic)] else { return nil }
        var best: GraphNode?
        var rank = Double.infinity
        for n in node.ancestors where n.progress.state != .known && !n.skipped {
            let next = n.progress.misses > 0 ? -Double(n.progress.misses) : n.progress.priority
            if next < rank { best = n; rank = next }
        }
        return best
    }

    init(nodes: [GraphNode], byTopic: [String: GraphNode]) { self.nodes = nodes; self.byTopic = byTopic }
}

/// A course snapshot shared by the graph and the planner. Only lessons with both cards and checks take part.
public func buildGraph(_ subject: String, _ pack: Pack, _ bank: Bank, _ study: Study, _ now: Millis) -> KnowledgeGraph {
    var checks: [String: [String]] = [:]
    let sections = Set(bank.sections.map(\.name))
    for q in bank.questions where sections.contains(q.section) { checks[topicKey(q.unit, q.topic), default: []].append(q.id) }
    var order: [String] = []
    var byTopic: [String: GraphNode] = [:]
    var byId: [String: GraphNode] = [:]
    let skips = skippedUnits(study)
    for lesson in pack.topics {
        let key = topicKey(lesson.unit, lesson.topic)
        guard let ids = checks[key] else { continue }
        let progress = conceptProgress(study, lesson, now, ids)
        let node = GraphNode(lesson: lesson, progress: progress, skipped: progress.state == .new && skips.contains(lesson.unit))
        if byTopic[key] == nil { order.append(key) }
        byTopic[key] = node
        byId[lessonId(lesson)] = node
    }
    let nodes = order.map { byTopic[$0]! }
    for node in nodes {
        for id in foundationIds(subject, node.lesson) {
            if let parent = byId[id], linkProblem(node, parent) == nil { connect(node, parent) }
        }
    }
    // Concurrent edits may each be valid alone but form a cycle together. Removals settle first, then the
    // remaining links connect in a stable order.
    let links = study.signals.filter { $0.kind == .link }
        .stableSorted { $0.at != $1.at ? $0.at < $1.at : jsLess($0.eventId, $1.eventId) }
    var activeOrder: [String] = []
    var active: [String: (GraphNode, GraphNode)] = [:]
    for link in links {
        guard let node = byTopic[topicKey(link.unit, link.topic)],
              let parent = byTopic[topicKey(link.prerequisiteUnit, link.prerequisiteTopic ?? "")],
              node !== parent, !node.parents.contains(where: { $0 === parent }) else { continue }
        let id = JS.array([.string(topicKey(node.lesson.unit, node.lesson.topic)),
                           .string(topicKey(parent.lesson.unit, parent.lesson.topic))]).text
        if active.removeValue(forKey: id) != nil { activeOrder.removeAll { $0 == id } }
        if link.active == true { active[id] = (node, parent); activeOrder.append(id) }
    }
    for id in activeOrder {
        let (node, parent) = active[id]!
        if linkProblem(node, parent) != nil { node.conflicts.append(parent) }
        else { connect(node, parent); node.custom.append(parent) }
    }
    return KnowledgeGraph(nodes: nodes, byTopic: byTopic)
}

// MARK: Study plan

public enum Focus: String, CaseIterable, Sendable {
    case balanced = "Balanced", catchUp = "Catch up", newTopics = "New topics"
}

public struct PlanStep: Hashable, Sendable {
    public var topic: TopicPack
    public var reason: String
    public var approach: String
}

/// The latest teach-back, case and imported summary prompts per topic. A later confident check settles a prompt.
private func prompts(_ study: Study) -> [String: (at: Millis, reason: String)] {
    var passes: [String: Millis] = [:]
    for r in study.results where r.right && r.sure {
        let k = topicKey(r.unit, r.topic)
        passes[k] = max(passes[k] ?? .min, r.at)
    }
    var rows: [String: (at: Millis, reason: String)] = [:]
    func add(_ s: Signal, _ at: Millis, _ reason: String) {
        let id = topicKey(s.unit, s.topic)
        if at >= (passes[id] ?? .min) && at > (rows[id]?.at ?? .min) { rows[id] = (at, reason) }
    }
    var latestOrder: [String] = []
    var latest: [String: Signal] = [:]
    for s in study.signals where s.kind == .teach || s.kind == .caseStudy {
        let id = s.kind.rawValue + topicKey(s.unit, s.topic)
        if let prior = latest[id] {
            if s.at > prior.at || (s.at == prior.at && jsLess(prior.eventId, s.eventId)) { latest[id] = s }
        } else { latestOrder.append(id); latest[id] = s }
    }
    for s in latestOrder.map({ latest[$0]! }) {
        if s.kind == .teach && s.rating != .clear {
            add(s, s.at, "You flagged your teach-back. Explain the missing step in your own words.")
        }
        if s.kind == .caseStudy && (s.right != true || s.reason != .clear) {
            add(s, s.at, "Follow up on your case. " + (caseReasons[s.reason ?? .unsure]?.action ?? ""))
        }
    }
    for s in latestSnapshots(study.signals) where studioNeedsWork(s) {
        add(s, s.observedAt ?? 0, (s.kind == .test ? "Test Prep" : "Flashcard Studio") + " · " + studioSummary(s))
    }
    return rows
}

/// A voluntary practice path. It cannot unlock a challenge, reschedule a question or award evidence.
public func planFor(_ subject: String, _ pack: Pack, _ bank: Bank, _ study: Study, _ now: Millis,
                    _ focus: Focus = .balanced) -> [PlanStep] {
    let graph = buildGraph(subject, pack, bank, study, now)
    let hints = prompts(study)
    let agenda = graph.nodes.compactMap { node -> (GraphNode, Double)? in
        let p = node.progress
        let hint = hints[topicKey(node.lesson.unit, node.lesson.topic)]
        if focus == .newTopics && p.state != .new { return nil }
        if focus == .catchUp && p.state == .new && hint == nil { return nil }
        if (p.state == .known || node.skipped) && hint == nil { return nil }
        let rank = min(p.priority, p.reviewId != nil ? 2 + (p.recall ?? 1) : .infinity,
                       p.state == .weak ? 3.6 : .infinity, hint != nil ? 3.75 : .infinity)
        return (node, rank)
    }.stableSorted { $0.1 < $1.1 }

    var steps: [PlanStep] = []
    var added: [ObjectIdentifier] = []
    func has(_ n: GraphNode) -> Bool { added.contains(ObjectIdentifier(n)) }
    func append(_ node: GraphNode, before: String?) {
        if has(node) { return }
        let topic = node.lesson, p = node.progress
        let hint = hints[topicKey(topic.unit, topic.topic)]?.reason
        let support = supportFor(p, study, topic)
        let approach = p.reviewId != nil ? "Scheduled check" : support.examples ? "Two worked examples"
            : BuiltIn.isBuiltIn(subject) ? ["Core practice", "Application", "Stretch practice"][support.target]
            : p.state == .new ? "New lesson" : p.state == .learning ? "Another example" : "Recall"
        let parts = [before.map { "Build a foundation for \($0)." }, hint,
                     hint != nil && (p.state == .known || p.state == .new) ? "" : p.reason]
        let reason = parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
        steps.append(PlanStep(topic: topic, reason: reason, approach: approach))
        added.append(ObjectIdentifier(node))
    }
    for (node, _) in agenda {
        if has(node) { continue }
        // Unmet prerequisites come before new or repeatedly missed topics. Urgent checks keep their place.
        var pending = [node]
        var visited: [ObjectIdentifier] = []
        while let item = pending.popLast() {
            if has(item) { continue }
            let p = item.progress
            if !visited.contains(ObjectIdentifier(item)) && p.reviewId == nil && (p.state == .weak || p.state == .new) {
                visited.append(ObjectIdentifier(item))
                pending.append(item)
                for parent in item.parents.reversed() {
                    let state = parent.progress.state
                    if state != .known && !parent.skipped && (focus != .newTopics || state == .new) { pending.append(parent) }
                }
                continue
            }
            append(item, before: item === node ? nil : node.lesson.topic)
        }
    }
    return steps
}

// MARK: Learning profile

public struct Tally: Hashable, Sendable { public var correct = 0, total = 0 }

public struct LearningProfile: Sendable {
    public var checks = 0, days = 0
    public var weeks: [(checks: Int, correct: Int)] = Array(repeating: (0, 0), count: 4)
    public var first = Tally(), delayed = Tally()
    public var confident = 0, confidentMisses = 0, unsureCorrect = 0
    public var reflection: (label: String, action: String, days: Int)?
    public var cases = 0, explanations = 0, snapshots = 0
}

/// Descriptive counts from lesson checks. A return counts when the previous check of the same question was 24 hours
/// or more before.
public func learningProfile(_ study: Study, _ now: Millis) -> LearningProfile {
    var p = LearningProfile()
    var days = Set<Int>()
    let today = dayOf(now)
    var previous: [String: Millis] = [:]
    let sorted = study.results.stableSorted { $0.at != $1.at ? $0.at < $1.at : (!$0.right && $1.right) }
    for r in sorted {
        let day = dayOf(r.at)
        days.insert(day)
        let w = 3 - Int((Double(today - day) / 7).rounded(.down))
        if (0...3).contains(w) {
            p.weeks[w].checks += 1
            if r.right { p.weeks[w].correct += 1 }
        }
        let id = JS.array([.opt(r.unit), .string(r.topic), .string(r.questionId)]).text
        if let last = previous[id] {
            if r.at - last >= MasteryPolicy.delay { p.delayed.total += 1; if r.right { p.delayed.correct += 1 } }
        } else {
            p.first.total += 1; if r.right { p.first.correct += 1 }
        }
        previous[id] = r.at
        if r.sure { p.confident += 1 }
        if r.sure && !r.right { p.confidentMisses += 1 }
        if !r.sure && r.right { p.unsureCorrect += 1 }
    }
    p.checks = study.results.count
    p.days = days.count
    var reflected: [(CaseReason, Set<Int>)] = []
    for s in study.signals where s.kind == .caseStudy && s.reason != .clear {
        guard let reason = s.reason else { continue }
        if let i = reflected.firstIndex(where: { $0.0 == reason }) { reflected[i].1.insert(dayOf(s.at)) }
        else { reflected.append((reason, [dayOf(s.at)])) }
    }
    if let top = reflected.filter({ $0.1.count >= 2 })
        .stableSorted(by: { $0.1.count != $1.1.count ? $0.1.count > $1.1.count : $0.0.rawValue < $1.0.rawValue }).first,
       let r = caseReasons[top.0] {
        p.reflection = (r.label, r.action, top.1.count)
    }
    p.cases = study.signals.filter { $0.kind == .caseStudy }.count
    p.explanations = study.signals.filter { $0.kind == .teach }.count
    p.snapshots = latestSnapshots(study.signals).count
    return p
}

// MARK: Cases

/// One decision in a case
public struct Probe: Decodable, Hashable, Sendable {
    public var prompt: String
    public var choices: [String]
    public var answer: Int
    public var why: String

    init(prompt: String, choices: [String], answer: Int, why: String) {
        self.prompt = prompt; self.choices = choices; self.answer = answer; self.why = why
    }
    init(_ card: Card) { self.init(prompt: card.prompt, choices: card.choices, answer: card.answer, why: card.why) }
}

/// Two decisions: the first opens a harder variation when right, a repair when wrong.
public struct Scenario: Decodable, Hashable, Sendable {
    public var id: String
    public var title: String
    public var opening: Probe
    public var repair: Probe
    public var stretch: Probe
    public var distinction: String

    public func followUp(_ first: Int) -> Probe { first == opening.answer ? stretch : repair }

    public func outcome(_ first: Int, _ second: Int) -> (right: Bool, note: String) {
        let initial = first == opening.answer
        let later = second == followUp(first).answer
        let note = initial && later ? "Both decisions held up. Explain what changed between them."
            : initial ? "The first decision held up. Which assumption changed in the second?"
            : later ? "You recovered with the extra clue. Try the first decision again without it."
            : "Both decisions need attention. Trace one example slowly before trying again."
        return (initial && later, note)
    }
}

public let scenarios: [Scenario] = (try? JSONDecoder().decode([Scenario].self, from: Data(caseLibraryJSON.utf8))) ?? []

public let caseReasons: [CaseReason: (label: String, action: String)] = {
    struct Row: Decodable { var label: String; var action: String }
    let rows = (try? JSONDecoder().decode([String: Row].self, from: Data(caseReasonsJSON.utf8))) ?? [:]
    var out: [CaseReason: (label: String, action: String)] = [:]
    for (k, v) in rows { if let r = CaseReason(rawValue: k) { out[r] = (v.label, v.action) } }
    return out
}()

private let sampling = try! NSRegularExpression(pattern: #"\bsampling\b"#, options: .caseInsensitive)
private let controls = try! NSRegularExpression(
    pattern: #"\b(?:internal controls?|control (?:testing|effectiveness|activities|design)|preventive controls?)\b"#,
    options: .caseInsensitive)

private func found(_ r: NSRegularExpression, _ s: String) -> Bool {
    r.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) != nil
}

/// The case for a lesson: an authored one for built-in lessons and matching audit topics, else three of the lesson's
/// own cards. nil when there are too few.
public func scenarioFor(_ subject: String, _ topic: TopicPack) -> Scenario? {
    if BuiltIn.isBuiltIn(subject), let first = topic.cards.first {
        let id = first.id.components(separatedBy: "/").prefix(3).joined(separator: "-")
        if id.hasPrefix(subject + "-"), let item = scenarios.first(where: { $0.id == id }) { return item }
    }
    if subject == personalSubject {
        if found(sampling, topic.topic), let item = scenarios.first(where: { $0.id == "audit-sample" }) { return item }
        if found(controls, topic.topic), let item = scenarios.first(where: { $0.id == "audit-controls" }) { return item }
    }
    let cards = topic.cards.filter { $0.kind != .explain }
    if cards.count < 3 { return nil }
    return Scenario(id: "lesson", title: "Practise with lesson cards", opening: Probe(cards[0]), repair: Probe(cards[1]),
                    stretch: Probe(cards[2]), distinction: "your choices with the source explanations")
}
