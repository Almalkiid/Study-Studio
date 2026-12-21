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
    /// False while cards are missing. It does not block the path.
    public var playable: Bool
}

public struct NodeStatus: Hashable, Sendable {
    public var passed = false
    /// 0–3 for a stage: passed, passed on the first try, passed its review three days later
    public var stars = 0
    /// A passed stage whose review is due
    public var due = false
    public var unlocked = false
    /// The next stop to play
    public var current = false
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
public func buildMap(_ bank: Bank, _ pack: Pack) -> [MapNode] {
    var cards: [String: TopicPack] = [:]
    for t in pack.topics where cards[t.key] == nil { cards[t.key] = t }
    var nodes: [MapNode] = []
    let worlds = bank.sections.filter { s in bank.questions.contains { $0.section == s.name } }
    for (world, section) in worlds.enumerated() {
        var number = 0
        func add(_ id: String, _ kind: NodeKind, unit: String?, topic: TopicPack?, topicName: String?, playable: Bool) {
            number += 1
            nodes.append(MapNode(id: id, kind: kind, world: world, worldName: section.name, unit: unit, topic: topic,
                                 topicName: topicName, number: number, playable: playable))
        }
        let inWorld = bank.questions.filter { $0.section == section.name }
        let units = inWorld.map(\.unit).uniqued().stableSorted { unitNumber($0) < unitNumber($1) }
        for unit in units {
            let topics = inWorld.filter { $0.unit == unit }.map(\.topic).uniqued()
            for name in topics {
                let topic = cards["\(unit)\n\(name)"]
                add("stage:\(unit)\n\(name)", .stage, unit: unit, topic: topic, topicName: name, playable: topic != nil)
            }
            add("boss:\(unit)", .boss, unit: unit, topic: nil, topicName: nil,
                playable: topics.allSatisfy { cards["\(unit)\n\($0)"] != nil })
        }
        // A tower opens once every area of its world can be played, and the castle once every tower can
        let whole = nodes.filter { $0.world == world && $0.kind == .boss }.allSatisfy(\.playable)
        add("tower:\(section.name)", .tower, unit: nil, topic: nil, topicName: nil, playable: whole)
        let allTowers = nodes.filter { $0.kind == .tower }.allSatisfy(\.playable)
        if world == worlds.count - 1 {
            add("castle", .castle, unit: nil, topic: nil, topicName: nil, playable: allTowers)
        }
    }
    return nodes
}

/// The size and pass mark of a boss, tower or castle. Without the bank a tower counts as full size: both pass at 80%.
func rule(_ id: String, _ bank: Bank?) -> ExamRule {
    if id.hasPrefix("boss:") { return Exams.boss }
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

/// Where every stop stands: passed, stars, due, and whether it is open.
public func statusOf(_ nodes: [MapNode], _ study: Study, _ now: Millis) -> [String: NodeStatus] {
    var out: [String: NodeStatus] = [:]
    var open = true
    var currentFound = false
    for n in nodes {
        var st = NodeStatus()
        if n.kind == .stage {
            let own = study.results.filter { $0.topic == n.topicName }
            if let firstIndex = own.firstIndex(where: { $0.right && $0.sure }) {
                let firstPass = own[firstIndex]
                st.passed = true
                let reviewed = own.contains { $0.right && $0.sure && $0.at - firstPass.at >= reviewAfter }
                st.stars = 1 + (firstIndex == 0 ? 1 : 0) + (reviewed ? 1 : 0)
                st.due = topicState(study, n.topicName!, now) == .due
            }
        } else {
            st.passed = study.exams.contains { $0.id == n.id && examPasses($0) }
        }
        st.unlocked = open && n.playable
        st.current = st.unlocked && !st.passed && !currentFound
        if st.current { currentFound = true }
        out[n.id] = st
        if n.playable && !st.passed { open = false }
    }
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

/// The questions for a boss (its unit), a tower (its world) or the castle (the whole exam, weighted by section).
public func pickExam(_ bank: Bank, _ node: MapNode, _ study: Study, _ random: Random = systemRandom) -> [Question] {
    var uses: [String: Int] = [:]
    for r in study.results { uses[r.questionId, default: 0] += 1 }
    for e in study.exams { for a in e.answers { uses[a.id, default: 0] += 1 } }
    func byTopic(_ qs: [Question]) -> [[Question]] {
        qs.map(\.topic).uniqued().map { t in qs.filter { $0.topic == t } }
    }
    if node.kind == .castle {
        let sections = bank.sections.map { s in bank.questions.filter { $0.section == s.name } }
        let counts = quotas(bank.sections.map(\.weight), sections.map(\.count), Exams.castle.size, random)
        return shuffled(sections.enumerated().flatMap { i, qs in mixed(byTopic(qs), counts[i], uses, random) }, random)
    }
    let pool = node.kind == .boss
        ? bank.questions.filter { $0.unit == node.unit }
        : bank.questions.filter { $0.section == node.worldName }
    return mixed(byTopic(pool), rule(node.id, bank).size, uses, random)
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
