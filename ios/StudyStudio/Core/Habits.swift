import Foundation

// The same rules as the web app's src/core/habits.ts, checked by the parity tests.

/// Rest days in hand at most, study days that earn one back, and the terms for earning back a lost count
public enum Rest {
    public static let most = 2, every = 5, worth = 3, answers = 3, window = 3
}

let fixSize = 5

public struct StudyDays: Equatable, Sendable {
    public struct EarnBack: Equatable, Sendable {
        public var days: Int
        /// How many more answers today bring the count back
        public var left: Int
    }

    /// Days studied, kept going across rest days
    public var days: Int
    public var rests: Int
    /// A count that ended a few days ago
    public var earnBack: EarnBack?
}

/// Worked out from the answers alone, so two devices that merge always agree. Today is never a missed day.
public func studyDays(_ study: Study, _ now: Millis) -> StudyDays {
    let today = dayOf(now)
    var answers: [Int: Int] = [:]
    func add(_ at: Millis, _ count: Int) {
        let day = dayOf(at)
        if count > 0 && day <= today { answers[day, default: 0] += count }
    }
    for r in study.results { add(r.at, 1) }
    for e in study.exams { add(e.at, e.answers.count) }

    var days = 0, rests = Rest.most, toward = 0
    var lost: (days: Int, until: Int)?
    var last: Int?
    /// Every day after the last study day and before this one was missed.
    func missUntil(_ day: Int) {
        guard let last, day - last - 1 > 0 else { return }
        let missed = day - last - 1
        let covered = min(rests, missed)
        rests -= covered
        if missed == covered { return }
        lost = days >= Rest.worth ? (days, last + covered + 1 + Rest.window) : nil
        days = 0
        rests = Rest.most
        toward = 0
    }
    for (day, count) in answers.sorted(by: { $0.key < $1.key }) {
        missUntil(day)
        days += 1
        if let back = lost, day <= back.until, count >= Rest.answers {
            days += back.days
            lost = nil
        }
        if rests < Rest.most {
            toward += 1
            if toward == Rest.every { rests += 1; toward = 0 }
        }
        last = day
    }
    missUntil(today)
    var earnBack: StudyDays.EarnBack?
    if let back = lost, today <= back.until {
        earnBack = .init(days: back.days, left: Rest.answers - (answers[today] ?? 0))
    }
    return StudyDays(days: days, rests: rests, earnBack: earnBack)
}

/// Today and the next seven days as the widget will show them
public func snapshot(_ study: Study, _ now: Millis) -> Snapshot {
    let calendar = Calendar.current
    let today = calendar.startOfDay(for: Date(timeIntervalSince1970: Double(now) / 1000))
    return Snapshot(days: (0...7).map { ahead in
        let date = calendar.date(byAdding: .day, value: ahead, to: today)!
        let at = ahead == 0 ? now : Int(date.timeIntervalSince1970 * 1000)
        let days = studyDays(study, at)
        return .init(date: calendar.dateComponents([.year, .month, .day], from: date), done: roundsToday(study, at),
                     days: days.days, rests: days.rests)
    })
}

/// Questions with a mistake to close, and when each was last missed. A wrong or unsure answer opens one; right and sure
/// on two days closes it. An exam has no confidence choice, so a right answer there closes nothing.
private func mistakes(_ study: Study, _ now: Millis) -> (open: [String: Int], today: Set<String>) {
    var tries = study.results.map { (id: $0.questionId, at: $0.at, closes: $0.right && $0.sure) }
    for e in study.exams where !isSkipTest(e.id) { for a in e.answers where !a.right { tries.append((id: a.id, at: e.at, closes: false)) } }
    let today = dayOf(now)
    var opened: [String: (order: Int, days: Set<Int>)] = [:]
    var answeredToday: Set<String> = []
    for (i, t) in tries.stableSorted(by: { $0.at < $1.at }).enumerated() {
        let day = dayOf(t.at)
        if day == today { answeredToday.insert(t.id) }
        if !t.closes {
            opened[t.id] = (i, [])
        } else if opened[t.id] != nil {
            opened[t.id]!.days.insert(day)
            if opened[t.id]!.days.count >= 2 { opened[t.id] = nil }
        }
    }
    return (opened.mapValues(\.order), answeredToday)
}

/// Each unit's mistakes from an earlier day, oldest first, each as a question with no cards.
public func fixRounds(_ pack: Pack, _ bank: Bank, _ study: Study, _ now: Millis) -> [String: [Round]] {
    let (open, today) = mistakes(study, now)
    let questions = Dictionary(bank.questions.map { ($0.id, $0) }, uniquingKeysWith: { $1 })
    let topics = Dictionary(pack.topics.map { ([$0.unit, $0.topic], $0) }, uniquingKeysWith: { $1 })
    var out: [String: [Round]] = [:]
    for (id, _) in open.sorted(by: { $0.value < $1.value }) where !today.contains(id) {
        guard let q = questions[id], let topic = topics[[q.unit, q.topic]] else { continue }
        if out[topic.unit, default: []].count < fixSize {
            out[topic.unit, default: []].append(Round(topic: topic, mode: .review, cards: [], question: q))
        }
    }
    return out
}

/// How many of these questions still have a mistake to close, today's answers included.
public func stillOpen(_ study: Study, _ ids: [String]) -> Int {
    let open = mistakes(study, 0).open
    return ids.filter { open[$0] != nil }.count
}

/// Any answer today, in a lesson or an exam
public func answeredToday(_ study: Study, _ now: Millis) -> Bool {
    let today = dayOf(now)
    return study.results.contains { dayOf($0.at) == today } || study.exams.contains { dayOf($0.at) == today }
}

public struct CaseStop: Sendable {
    public var topic: TopicPack
    public var item: Scenario
    public var done: Bool
}

/// The unit's case to try next. Topics without a saved reflection come first, in map order.
public func caseStop(_ subject: String, _ nodes: [MapNode], _ status: [String: NodeStatus], _ study: Study, _ unit: String) -> CaseStop? {
    let cases: [CaseStop] = nodes.compactMap { n in
        guard n.kind == .stage, n.unit == unit, let topic = n.topic, status[n.id]?.passed == true,
              let item = scenarioFor(subject, topic) else { return nil }
        return CaseStop(topic: topic, item: item, done: study.signals.contains {
            $0.kind == .caseStudy && $0.unit == unit && $0.topic == topic.topic && $0.caseId == item.id
        })
    }
    return cases.first { !$0.done } ?? cases.first
}

/// About one minute: a question on something already met, or the first two cards of the next topic and its question.
public func quickRound(_ nodes: [MapNode], _ status: [String: NodeStatus], _ bank: Bank, _ study: Study, _ now: Millis,
                       _ random: Random = systemRandom) -> Round? {
    let stages = nodes.filter { $0.kind == .stage && $0.topic != nil && status[$0.id]?.unlocked == true }
    let passed = stages.filter { status[$0.id]!.passed && !status[$0.id]!.skipped }
    func lastAt(_ n: MapNode) -> Millis {
        study.results.filter { $0.topic == n.topicName && $0.unit == n.unit }.map(\.at).max() ?? .min
    }
    guard let topic = (passed.first { status[$0.id]!.due } ?? passed.min { lastAt($0) < lastAt($1) }
                       ?? stages.first { !status[$0.id]!.skipped })?.topic
    else { return nil }
    var round = stageRound(topic, bank, study, now, random)
    if round.question == nil { return nil }
    round.cards = round.mode == .new ? Array(round.cards.prefix(2)) : []
    return round
}
