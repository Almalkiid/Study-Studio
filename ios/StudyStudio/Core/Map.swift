import Foundation

public enum NodeKind: String, Sendable {
    case stage, boss, tower, castle

    public var examName: String {
        switch self {
        case .stage: "Stage"
        case .boss: "Boss"
        case .tower: "World tower"
        case .castle: "Final castle"
        }
    }
}

/// One stop on the path. Worlds are the bank's sections, areas its units, and stages its topics.
public struct MapNode: Hashable, Identifiable, Sendable {
    public var id: String
    public var kind: NodeKind
    /// Index of the world (section). The castle sits at the end of the last world.
    public var world: Int
    public var worldName: String
    /// The unit for a stage or boss
    public var unit: String?
    /// The topic's cards, for a stage that has them
    public var topic: TopicPack?
    public var topicName: String?
    /// Its number on the path, counted from 1 in each world
    public var number: Int
    /// False while cards are missing, or a challenge lacks questions. It does not block the path.
    public var playable: Bool
    /// A challenge the bank cannot fill: questions it has, and needs
    public var shortfall: (available: Int, required: Int)?
    /// A stage's check questions. Only these are eligible for scheduled reviews.
    public var checkIds: [String]?

    /// What a sitting is called
    public var examName: String {
        switch unitTestKind(id) {
        case .skip: "Skip test"
        case .gold: "Gold test"
        case nil: kind.examName
        }
    }

    public static func == (a: MapNode, b: MapNode) -> Bool {
        a.id == b.id && a.playable == b.playable && a.topic == b.topic && a.number == b.number && a.world == b.world
    }
    public func hash(into h: inout Hasher) { h.combine(id) }
}

public struct NodeStatus: Hashable, Sendable {
    public var progress: ConceptProgress?
    public var passed = false
    /// 0–3 for a stage: passed, passed on the first try, passed its review three days later
    public var stars = 0
    /// A stage whose review is due
    public var due = false
    /// A stage being learned again after a miss or unsure answer
    public var needsReview = false
    public var weak = false
    public var unlocked = false
    /// The next stop to play
    public var current = false
    /// A stage passed only by its unit's skip test, so its lesson was never taken
    public var skipped = false
    /// For a passed boss: its gold test is won, ready to take, or opens on a later day
    public var gold: Gold?

    public enum Gold: String, Sendable { case won, ready, later }
}

public struct ExamRule: Sendable {
    public var size: Int
    public var pass: Double
}

private enum Exams {
    static let boss = ExamRule(size: 5, pass: 0.8)
    static let tower = ExamRule(size: 20, pass: 0.8)
    static let smallTower = ExamRule(size: 10, pass: 0.8)
    static let castle = ExamRule(size: 100, pass: 0.75)
}

private let unitPattern = try! NSRegularExpression(pattern: #"^Study Unit (\d+)"#)

func unitNumber(_ unit: String) -> Int {
    let ns = unit as NSString
    guard let m = unitPattern.firstMatch(in: unit, range: NSRange(location: 0, length: ns.length)) else { return 0 }
    return Int(ns.substring(with: m.range(at: 1))) ?? 0
}

/// The whole path, built from the question bank: what can be played comes from the card packs.
public func buildMap(_ bank: Bank, _ pack: Pack, includeCastle: Bool = true) -> [MapNode] {
    var cards: [String: TopicPack] = [:]
    for t in pack.topics where cards[t.key] == nil { cards[t.key] = t }
    var nodes: [MapNode] = []
    let worlds = bank.sections.filter { s in bank.questions.contains { $0.section == s.name } }
    for (world, section) in worlds.enumerated() {
        var number = 0
        func add(_ id: String, _ kind: NodeKind, unit: String?, topic: TopicPack?, topicName: String?, playable: Bool,
                 checkIds: [String]? = nil) {
            number += 1
            nodes.append(MapNode(id: id, kind: kind, world: world, worldName: section.name, unit: unit, topic: topic,
                                 topicName: topicName, number: number, playable: playable, checkIds: checkIds))
        }
        let inWorld = bank.questions.filter { $0.section == section.name }
        let units = inWorld.map(\.unit).uniqued().stableSorted { unitNumber($0) < unitNumber($1) }
        for unit in units {
            let topics = inWorld.filter { $0.unit == unit }.map(\.topic).uniqued()
            for name in topics {
                let topic = cards["\(unit)\n\(name)"]
                let ids = inWorld.filter { $0.unit == unit && $0.topic == name }.map(\.id)
                add("stage:\(unit)\n\(name)", .stage, unit: unit, topic: topic, topicName: name, playable: topic != nil,
                    checkIds: ids)
            }
            add("boss:\(unit)", .boss, unit: unit, topic: nil, topicName: nil,
                playable: topics.allSatisfy { cards["\(unit)\n\($0)"] != nil })
        }
        // A tower opens once every area of its world can be played, and the castle once every tower can
        let whole = nodes.filter { $0.world == world && $0.kind == .boss }.allSatisfy(\.playable)
        add("tower:\(section.name)", .tower, unit: nil, topic: nil, topicName: nil, playable: whole)
        let allTowers = nodes.filter { $0.kind == .tower }.allSatisfy(\.playable)
        if includeCastle && world == worlds.count - 1 {
            add("castle", .castle, unit: nil, topic: nil, topicName: nil, playable: allTowers)
        }
    }
    for i in nodes.indices where nodes[i].kind != .stage && nodes[i].playable {
        let a = examAvailability(nodes[i], bank)
        if !a.ready {
            nodes[i].shortfall = (a.available, a.required)
            nodes[i].playable = false
        }
    }
    return nodes
}

/// The size and pass mark of a boss, tower or castle. Without the bank a tower counts as full size: both pass at 80%.
func rule(_ id: String, _ bank: Bank?) -> ExamRule {
    if id.hasPrefix("boss:") || unitTestKind(id) != nil { return Exams.boss }
    if id == "castle" { return Exams.castle }
    let section = String(id.dropFirst("tower:".count))
    let units = bank.map { b in Set(b.questions.filter { $0.section == section }.map(\.unit)).count } ?? 3
    return units <= 2 ? Exams.smallTower : Exams.tower
}

public func examRule(_ node: MapNode, _ bank: Bank) -> ExamRule { rule(node.id, bank) }

/// A sitting passes when its share right reaches the boss, tower or castle mark.
public func examPasses(_ result: ExamResult) -> Bool {
    guard !result.answers.isEmpty else { return false }
    let share = Double(result.answers.filter(\.right).count) / Double(result.answers.count)
    return share >= rule(result.id, nil).pass - 1e-9
}

/// Two more sittings of a unit's questions, marked only at the end: one skips its lessons, one turns a passed boss gold.
public enum UnitTest: String, Sendable { case skip, gold }

public func unitTestKind(_ id: String) -> UnitTest? { isSkipTest(id) ? .skip : id.hasPrefix("gold:") ? .gold : nil }

public func unitTest(_ kind: UnitTest, _ boss: MapNode) -> MapNode {
    var test = boss
    test.id = "\(kind.rawValue):\(boss.unit ?? "")"
    return test
}

/// Units passed with a skip test
func skippedUnits(_ study: Study) -> Set<String> {
    Set(study.exams.filter { isSkipTest($0.id) && examPasses($0) }.map { String($0.id.dropFirst("skip:".count)) })
}

private func satToday(_ study: Study, _ id: String, _ now: Millis) -> Bool {
    study.exams.contains { $0.id == id && dayOf($0.at) == dayOf(now) }
}

/// The skip test for a unit with no work in it yet, once a day.
public func skipTest(_ nodes: [MapNode], _ status: [String: NodeStatus], _ study: Study, _ unit: String, _ now: Millis) -> MapNode? {
    guard let boss = nodes.first(where: { $0.kind == .boss && $0.unit == unit }), boss.playable, status[boss.id]?.passed != true,
          nodes.allSatisfy({ $0.kind != .stage || $0.unit != unit || (status[$0.id]?.progress?.state ?? .new) == .new })
    else { return nil }
    let test = unitTest(.skip, boss)
    return satToday(study, test.id, now) ? nil : test
}

/// The gold test opens the day after the unit is passed, because remembering later is the point. Once a day.
private func goldState(_ boss: MapNode, _ sittings: [ExamResult], _ study: Study, _ now: Millis) -> NodeStatus.Gold? {
    guard boss.playable, let passedOn = sittings.map({ dayOf($0.at) }).min() else { return nil }
    let id = unitTest(.gold, boss).id
    if study.exams.contains(where: { $0.id == id && examPasses($0) }) { return .won }
    return dayOf(now) > passedOn && !satToday(study, id, now) ? .ready : .later
}

/// A stable game reward, independent of the memory schedule.
let thirdStarAfter: Millis = 3 * 86_400_000

/// Where every stop stands: passed, stars, review state, whether it is open, and which to play next.
public func statusOf(_ nodes: [MapNode], _ study: Study, _ now: Millis) -> [String: NodeStatus] {
    var out: [String: NodeStatus] = [:]
    var open = true
    var bestId: String?
    var rank = Double.infinity
    var deferred = false
    let skips = skippedUnits(study)
    for n in nodes {
        var st = NodeStatus()
        let progress = n.topic.map { conceptProgress(study, $0, now, n.checkIds) }
        let state = progress?.state ?? .new
        if n.kind == .stage, let topic = n.topic {
            let target = Target(topic)
            let own = study.results.filter { matches(target, topic: $0.topic, unit: $0.unit) }
            if let firstIndex = own.firstIndex(where: { $0.right && $0.sure }) {
                let first = own[firstIndex]
                st.passed = true
                let later = own.contains { $0.right && $0.sure && $0.at - first.at >= thirdStarAfter }
                st.stars = 1 + (firstIndex == 0 ? 1 : 0) + (later ? 1 : 0)
            } else if skips.contains(n.unit ?? "") { st.passed = true; st.skipped = true }
        } else if n.kind != .stage {
            let skip = n.kind == .boss ? unitTest(.skip, n).id : nil
            let sittings = study.exams.filter { ($0.id == n.id || $0.id == skip) && examPasses($0) }
            st.passed = !sittings.isEmpty
            if n.kind == .boss { st.gold = goldState(n, sittings, study, now) }
            if deferred { open = false }
        }
        // Direct practice must leave an open review, even where the path has not reached this stage.
        st.unlocked = n.playable && (open || st.passed || (progress != nil && state != .new))
        st.progress = progress
        st.due = state == .due
        st.needsReview = state == .learning || state == .weak
        st.weak = state == .weak
        out[n.id] = st
        if st.unlocked && (n.kind == .stage ? !st.skipped || state != .new : !st.passed) {
            let next = progress?.priority ?? 4
            if next < rank { bestId = n.id; rank = next }
        }
        // After two misses another stage in this unit opens, but the boss still needs a pass.
        if n.playable && !st.passed {
            if state == .weak { deferred = true } else { open = false }
        }
    }
    if let bestId { out[bestId]?.current = true }
    return out
}

/// Takes `count` questions, least used first, turn by turn across the groups so every topic is mixed in.
func mixed(_ groups: [[Question]], _ count: Int, _ uses: [String: Int], _ random: Random) -> [Question] {
    let use = { (q: Question) in uses[q.id] ?? 0 }
    var queues = shuffled(groups, random).map { shuffled($0, random).stableSorted { use($0) < use($1) } }
    var out: [Question] = []
    while out.count < count && queues.contains(where: { !$0.isEmpty }) {
        let fewest = queues.filter { !$0.isEmpty }.map { use($0[0]) }.min()!
        for i in queues.indices where out.count < count && !queues[i].isEmpty && use(queues[i][0]) == fewest {
            out.append(queues[i].removeFirst())
        }
    }
    return shuffled(out, random)
}

/// Counts and draws from the same pool, including for older imports with repeated ids or sections.
private func examPool(_ node: MapNode, _ bank: Bank) -> (questions: [Question], sections: [(String, Double)], required: Int) {
    var sections: [(String, Double)] = []
    for s in bank.sections where s.weight.isFinite && s.weight > 0 {
        if let i = sections.firstIndex(where: { $0.0 == s.name }) { sections[i].1 = s.weight } else { sections.append((s.name, s.weight)) }
    }
    var seen = Set<String>()
    let questions = bank.questions.filter { q in
        if node.kind == .stage { return false }
        if node.kind == .castle ? !sections.contains(where: { $0.0 == q.section }) : q.section != node.worldName { return false }
        if node.kind == .boss && q.unit != node.unit { return false }
        let id = q.id.trimmingCharacters(in: .whitespacesAndNewlines)
        if id.isEmpty || seen.contains(id) { return false }
        if q.options.count < 2 || q.answer < 0 || q.answer >= q.options.count { return false }
        seen.insert(id)
        return true
    }
    return (questions, sections, rule(node.id, bank).size)
}

public func examAvailability(_ node: MapNode, _ bank: Bank) -> (available: Int, required: Int, ready: Bool) {
    let p = examPool(node, bank)
    return (p.questions.count, p.required, p.questions.count >= p.required)
}

/// A complete sitting for a boss (its unit), a tower (its world) or the castle (the whole exam, weighted by section).
/// Empty when the bank cannot supply enough distinct questions.
public func pickExam(_ bank: Bank, _ node: MapNode, _ study: Study, _ random: Random = systemRandom) -> [Question] {
    let (questions, sections, required) = examPool(node, bank)
    if questions.count < required { return [] }
    var uses: [String: Int] = [:]
    for r in study.results { uses[r.questionId, default: 0] += 1 }
    for e in study.exams { for a in e.answers { uses[a.id, default: 0] += 1 } }
    func byTopic(_ qs: [Question]) -> [[Question]] {
        qs.map(\.topic).uniqued().map { t in qs.filter { $0.topic == t } }
    }
    if node.kind == .castle {
        let groups = sections.map { s in questions.filter { $0.section == s.0 } }
        let counts = quotas(sections.map(\.1), groups.map(\.count), required, random)
        let picked = groups.enumerated().flatMap { i, qs in mixed(byTopic(qs), counts[i], uses, random) }
        return picked.count == required ? shuffled(picked, random) : []
    }
    return mixed(byTopic(questions), required, uses, random)
}

public func finishExam(_ study: Study, _ result: ExamResult) -> Study {
    var next = study
    next.exams.append(result)
    return next
}

/// Topics missed in a sitting, most missed first
public func missedTopics(_ result: ExamResult) -> [String] {
    var order: [String] = []
    var count: [String: Int] = [:]
    for a in result.answers where !a.right {
        if count[a.topic] == nil { order.append(a.topic) }
        count[a.topic, default: 0] += 1
    }
    return order.stableSorted { count[$0]! > count[$1]! }
}

/// How many questions each group gives, by weight. Groups that have run out are filled from the others. Parts of a
/// question are drawn by chance, so a small share still gets its turn over several small sets.
public func quotas(_ weights: [Double], _ available: [Int], _ size: Int, _ random: Random = systemRandom) -> [Int] {
    var out = weights.map { _ in 0 }
    var left = min(size, available.reduce(0, +))
    while left > 0 {
        let room = available.indices.map { available[$0] - out[$0] }
        let total = weights.indices.reduce(0.0) { $0 + (room[$1] > 0 ? weights[$1] : 0) }
        let share = weights.indices.map { room[$0] > 0 ? (weights[$0] / total) * Double(left) : 0 }
        var give = share.indices.map { min(Int(share[$0].rounded(.down)), room[$0]) }
        let frac = { (n: Double) in n - n.rounded(.down) }
        var rest = share.indices.map { give[$0] < room[$0] ? frac(share[$0]) : 0 }
        var extra = Int((share.reduce(0) { $0 + frac($1) }).rounded(.toNearestOrAwayFromZero))
        while extra > 0 && rest.contains(where: { $0 > 0 }) {
            extra -= 1
            var at = random() * rest.reduce(0, +)
            var drawn: Int? = nil
            for (i, n) in rest.enumerated() where n > 0 {
                at -= n
                if at < 0 { drawn = i; break }
            }
            let i = drawn ?? rest.firstIndex(where: { $0 > 0 })!
            give[i] += 1
            rest[i] = 0
        }
        for i in give.indices { out[i] += give[i] }
        let given = give.reduce(0, +)
        if given == 0 { break } // Guards against a loop that could not move, which the web app never meets
        left -= given
    }
    return out
}
