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
let reviewAfter: Millis = 3 * 86_400_000

/// Where a topic stands, from its last check answers. Right and sure makes it known, and due for review three days
/// later. Two wrong in a row makes it weak. Anything else is still being learned.
public func topicState(_ study: Study, _ topic: String, _ now: Millis) -> TopicState {
    let own = study.results.filter { $0.topic == topic }
    guard let last = own.last else { return .new }
    if last.right && last.sure { return now - last.at >= reviewAfter ? .due : .known }
    if !last.right && own.count >= 2 && !own[own.count - 2].right { return .weak }
    return .learning
}

private let order: [TopicState] = [.due, .learning, .new, .weak]

func questionsFor(_ bank: Bank, _ topic: TopicPack) -> [Question] {
    bank.questions.filter { $0.topic == topic.topic && $0.unit == topic.unit }
}

/// The next round, or nil when every topic is known and none is due. A topic the bank cannot check is left out.
public func nextRound(_ pack: Pack, _ bank: Bank?, _ study: Study, _ now: Millis, _ random: Random = systemRandom) -> Round? {
    let usable = pack.topics.filter { t in bank.map { !questionsFor($0, t).isEmpty } ?? true }
    for state in order {
        guard let topic = usable.first(where: { topicState(study, $0.topic, now) == state }) else { continue }
        let mode: Mode = state == .due ? .review : state == .new ? .new : .angle
        return Round(topic: topic, mode: mode, cards: cardsFor(topic, mode, study),
                     question: bank.flatMap { pickCheck($0, topic, study, random) })
    }
    return nil
}

/// A new topic: a guess first (asking before teaching helps that point stick), then 2 explanations, then 1 more question.
/// Another angle: 1 new explanation, then 1 question. A review tests memory, so it is 2 questions and no explanation.
func cardsFor(_ topic: TopicPack, _ mode: Mode, _ study: Study) -> [Card] {
    func pick(angle: Bool, explain: Bool) -> [Card] {
        topic.cards.filter { $0.isAngle == angle && $0.isExplain == explain }
    }
    switch mode {
    case .new:
        let asks = pick(angle: false, explain: false)
        let explains = Array(pick(angle: false, explain: true).prefix(2))
        return Array(asks.prefix(1)) + explains + Array(asks.dropFirst().prefix(1))
    case .angle:
        return leastSeen(pick(angle: true, explain: true), study, 1) + leastSeen(pick(angle: true, explain: false), study, 1)
    case .review:
        return leastSeen(pick(angle: false, explain: false), study, 2)
    }
}

/// The round for one stage on the map: a new topic is taught, a known one is reviewed, anything else gets another angle.
public func stageRound(_ topic: TopicPack, _ bank: Bank?, _ study: Study, _ now: Millis, _ random: Random = systemRandom) -> Round {
    let state = topicState(study, topic.topic, now)
    let mode: Mode = state == .new ? .new : (state == .known || state == .due) ? .review : .angle
    return Round(topic: topic, mode: mode, cards: cardsFor(topic, mode, study),
                 question: bank.flatMap { pickCheck($0, topic, study, random) })
}

/// Cards never shown come first, then those shown longest ago, keeping the pack's order.
func leastSeen(_ cards: [Card], _ study: Study, _ count: Int) -> [Card] {
    var lastSeen: [String: Int] = [:]
    for (i, id) in study.shown.enumerated() { lastSeen[id] = i }
    return cards.stableSorted { (lastSeen[$0.id] ?? -1) < (lastSeen[$1.id] ?? -1) }.prefix(count).map { $0 }
}

/// A question on the topic not used before, else the one used longest ago. nil when the bank has none.
public func pickCheck(_ bank: Bank, _ topic: TopicPack, _ study: Study, _ random: Random = systemRandom) -> Question? {
    let all = questionsFor(bank, topic)
    if all.isEmpty { return nil }
    var used: [String: Millis] = [:]
    for r in study.results { used[r.questionId] = r.at }
    let fresh = all.filter { used[$0.id] == nil }
    if !fresh.isEmpty {
        let i = Int((random() * Double(fresh.count)).rounded(.down))
        return fresh[min(i, fresh.count - 1)]
    }
    return all.dropFirst().reduce(all[0]) { a, b in used[b.id]! < used[a.id]! ? b : a }
}

public func finishRound(_ study: Study, _ round: Round, _ result: CheckResult) -> Study {
    var next = study
    next.results.append(result)
    next.shown.append(contentsOf: round.cards.map(\.id))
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
