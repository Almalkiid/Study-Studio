import Foundation

public enum Mode: String, Sendable {
    case new, angle, review

    public var label: String {
        switch self {
        case .new: "New topic"
        case .angle: "Another angle"
        case .review: "Quick review"
        }
    }
}

public struct Round: Hashable, Sendable {
    public var topic: TopicPack
    public var mode: Mode
    public var cards: [Card]
    /// nil when no question bank is loaded
    public var question: Question?
}

public enum TopicState: String, Sendable {
    case new, learning, known, due, weak
}

public let dailyGoal = 5

func questionsFor(_ bank: Bank, _ topic: TopicPack) -> [Question] {
    bank.questions.filter { $0.topic == topic.topic && $0.unit == topic.unit }
}

/// Older records have only names. Uses the bank's question ids to tell repeated names apart; an ambiguous record
/// keeps no unit, so one pass is never counted in two units.
public func resolveUnits(_ study: Study, _ bank: Bank) -> Study {
    var units: [String: [String]] = [:]
    func add(_ key: String, _ unit: String) {
        if !(units[key]?.contains(unit) ?? false) { units[key, default: []].append(unit) }
    }
    for q in bank.questions {
        add(JS.array([.string(q.topic), .string(q.id)]).text, q.unit)
        add(JS.array([.string(q.topic)]).text, q.unit)
    }
    func unitOf(_ id: String, _ topic: String) -> String? {
        let candidates = units[JS.array([.string(topic), .string(id)]).text] ?? units[JS.array([.string(topic)]).text]
        return candidates?.count == 1 ? candidates![0] : nil
    }
    var out = study
    out.results = study.results.map { r in var r = r; if r.unit == nil { r.unit = unitOf(r.questionId, r.topic) }; return r }
    out.exams = study.exams.map { e in
        var e = e
        e.answers = e.answers.map { a in var a = a; if a.unit == nil { a.unit = unitOf(a.id, a.topic) }; return a }
        return e
    }
    return out
}

public func topicState(_ study: Study, _ topic: TopicPack, _ now: Millis) -> TopicState {
    conceptProgress(study, topic, now).state
}

/// The most urgent topic's round, or nil when nothing is due. A topic the bank cannot check is left out.
public func nextRound(_ pack: Pack, _ bank: Bank?, _ study: Study, _ now: Millis, _ random: Random = systemRandom) -> Round? {
    var best: TopicPack?
    var rank = Double.infinity
    for t in pack.topics {
        let ids = bank.map { questionsFor($0, t).map(\.id) }
        if ids?.isEmpty == true { continue }
        let next = conceptProgress(study, t, now, ids).priority
        if next < rank { best = t; rank = next }
    }
    return best.map { stageRound($0, bank, study, now, random) }
}

/// A new topic: a guess first (asking before teaching helps that point stick), then 2 explanations, then 1 more question.
/// Another angle: alternate explanations and questions; repeated misses get a second worked example.
/// A review tests memory, so it is 2 questions and no explanation. Both end with a picture to complete when the
/// learner has already seen one of the topic's drawings.
func cardsFor(_ topic: TopicPack, _ mode: Mode, _ study: Study, _ weak: Bool) -> [Card] {
    func pick(angle: Bool, explain: Bool) -> [Card] {
        topic.cards.filter { $0.isAngle == angle && $0.isExplain == explain }
    }
    switch mode {
    case .new:
        let asks = pick(angle: false, explain: false)
        let explains = Array(pick(angle: false, explain: true).prefix(2))
        return Array(asks.prefix(1)) + explains + Array(asks.dropFirst().prefix(1))
    case .angle:
        let pairs = weak ? 2 : 1
        let ideas = leastSeen(pick(angle: true, explain: true), study, pairs)
        let questions = leastSeen(pick(angle: true, explain: false), study, pairs)
        var out: [Card] = []
        for (i, idea) in ideas.enumerated() {
            out.append(idea)
            if i < questions.count { out.append(questions[i]) }
        }
        return out + leastSeen(seenBlanks(topic, study.shown), study, 1)
    case .review:
        return leastSeen(pick(angle: false, explain: false) + pick(angle: true, explain: false), study, 2)
            + leastSeen(seenBlanks(topic, study.shown), study, 1)
    }
}

/// Author estimates for the five checks of each starter lesson: 0 a definition or direct substitution, 1 an
/// application, 2 a transfer, comparison or multi-step task. Never inferred for an imported question.
private let bands: [String: [Int]] = [
    "statistics/1/1": [1, 0, 0, 2, 1], "statistics/1/2": [0, 1, 2, 1, 0], "statistics/1/3": [0, 1, 2, 1, 2],
    "statistics/2/1": [1, 0, 1, 0, 2], "statistics/2/2": [1, 1, 2, 0, 2], "statistics/2/3": [0, 0, 1, 2, 1],
    "physics/1/1": [1, 0, 0, 2, 1], "physics/1/2": [1, 1, 0, 2, 0], "physics/1/3": [1, 0, 2, 1, 2],
    "physics/2/1": [1, 1, 0, 0, 2], "physics/2/2": [0, 1, 2, 2, 1], "physics/2/3": [2, 1, 0, 1, 2],
]

/// Only a question that is exactly one of the built-in courses' has a band.
public func checkBand(_ question: Question) -> Int? {
    guard BuiltIn.question(question.id) == question else { return nil }
    let parts = question.id.components(separatedBy: "/check/")
    guard parts.count == 2, let i = Int(parts[1]), let list = bands[parts[0]], i >= 0, i < list.count else { return nil }
    return list[i]
}

public func supportFor(_ p: ConceptProgress, _ study: Study, _ topic: TopicPack) -> (examples: Bool, target: Int) {
    let target = Target(topic)
    var recent: [CheckResult] = []
    if p.state == .learning && p.attempts >= 3 {
        recent = Array(study.results.filter { matches(target, topic: $0.topic, unit: $0.unit) }
            .stableSorted { $0.at > $1.at }.prefix(3))
    }
    let examples = p.state == .weak || (recent.count == 3 && recent.allSatisfy { !$0.right || !$0.sure })
    let level = p.state == .weak || p.state == .learning ? 0 : p.distinct > 0 ? 2 : 1
    return (examples, level)
}

/// The round for one stage on the map: a new topic is taught, a known one is reviewed, anything else gets another angle.
public func stageRound(_ topic: TopicPack, _ bank: Bank?, _ study: Study, _ now: Millis, _ random: Random = systemRandom) -> Round {
    let questions = bank.map { questionsFor($0, topic) } ?? []
    let progress = conceptProgress(study, topic, now, questions.map(\.id))
    let support = supportFor(progress, study, topic)
    let mode: Mode = progress.state == .new ? .new : (progress.state == .known || progress.state == .due) ? .review : .angle
    let scheduled = questions.first { $0.id == progress.reviewId }
    let question = scheduled ?? bank.flatMap { pickCheck($0, topic, study, random, avoid: progress.avoidId, target: support.target) }
    return Round(topic: topic, mode: mode, cards: cardsFor(topic, mode, study, support.examples), question: question)
}

/// Cards never shown come first, then those shown longest ago, keeping the pack's order.
func leastSeen(_ cards: [Card], _ study: Study, _ count: Int) -> [Card] {
    var lastSeen: [String: Int] = [:]
    for (i, id) in study.shown.enumerated() { lastSeen[id] = i }
    return cards.stableSorted { (lastSeen[$0.id] ?? -1) < (lastSeen[$1.id] ?? -1) }.prefix(count).map { $0 }
}

/// A question on the topic not used before, closest to the wanted level, else the one used longest ago.
/// nil when the bank has none.
public func pickCheck(_ bank: Bank, _ topic: TopicPack, _ study: Study, _ random: Random = systemRandom,
                      avoid: String? = nil, target: Int = 1) -> Question? {
    let questions = questionsFor(bank, topic)
    if questions.isEmpty { return nil }
    let other = questions.filter { $0.id != avoid }
    let all = other.isEmpty ? questions : other
    var used: [String: Millis] = [:]
    for r in study.results { used[r.questionId] = r.at }
    for e in study.exams { for a in e.answers { used[a.id] = max(used[a.id] ?? .min, e.at) } }
    let fresh = all.filter { used[$0.id] == nil }
    if !fresh.isEmpty {
        let distance = { (q: Question) in abs((checkBand(q) ?? target) - target) }
        let best = fresh.map(distance).min()!
        let pool = fresh.filter { distance($0) == best }
        let i = Int((random() * Double(pool.count)).rounded(.down))
        return pool[min(i, pool.count - 1)]
    }
    return all.dropFirst().reduce(all[0]) { a, b in used[b.id]! < used[a.id]! ? b : a }
}

/// Records the round's check, with its unit and cards, so another device can replay it exactly.
public func finishRound(_ study: Study, _ round: Round, _ result: CheckResult) -> Study {
    var next = study
    var r = result
    r.unit = round.topic.unit
    r.shown = round.cards.map(\.id)
    next.results.append(r)
    next.shown.append(contentsOf: r.shown!)
    return next
}

public func roundsToday(_ study: Study, _ now: Millis) -> Int {
    let today = dayOf(now)
    return study.results.filter { dayOf($0.at) == today }.count
}

/// The local calendar day, as a number that goes up by one each day.
public func dayOf(_ at: Millis) -> Int {
    let date = Date(timeIntervalSince1970: Double(at) / 1000)
    let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
    return daysFromCivil(c.year!, c.month!, c.day!)
}

/// Days since 1970-01-01 for a calendar date (Howard Hinnant's algorithm).
func daysFromCivil(_ year: Int, _ month: Int, _ day: Int) -> Int {
    let y = month <= 2 ? year - 1 : year
    let era = (y >= 0 ? y : y - 399) / 400
    let yoe = y - era * 400
    let mp = (month + 9) % 12
    let doy = (153 * mp + 2) / 5 + day - 1
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    return era * 146_097 + doe - 719_468
}

/// Days in a row with a finished round. Today does not break it until it is over.
public func streak(_ study: Study, _ now: Millis) -> Int {
    let days = Set(study.results.map { dayOf($0.at) })
    var day = dayOf(now)
    if !days.contains(day) { day -= 1 }
    var count = 0
    while days.contains(day) { count += 1; day -= 1 }
    return count
}
