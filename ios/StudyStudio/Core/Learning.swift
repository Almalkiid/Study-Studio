import Foundation

// MARK: FSRS (ts-fsrs 5.4.2, long-term scheduling, no fuzz), as the web app runs it

private let day: Millis = 86_400_000

enum FSRS {
    static let w: [Double] = [0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
                              1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542]
    static let requestRetention = 0.90
    static let maximumInterval = 36_500.0
    static let sMin = 0.001

    enum Rating: Int { case again = 1, hard, good, easy }

    struct Card: Hashable {
        var due: Millis
        var stability = 0.0
        var difficulty = 0.0
        var reviewed = false
        var lastReview: Millis?
    }

    static func roundTo(_ x: Double, _ decimals: Double = 8) -> Double {
        let f = pow(10, decimals)
        return jsRound(x * f) / f
    }

    static func clamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double { min(max(v, lo), hi) }

    static let decay = -w[20]
    static let factor = roundTo(exp(pow(decay, -1) * log(0.9)) - 1)
    static let intervalModifier = roundTo((pow(requestRetention, 1 / decay) - 1) / factor)

    static func forgettingCurve(_ elapsedDays: Double, _ stability: Double) -> Double {
        roundTo(pow(1 + factor * elapsedDays / stability, decay))
    }

    static func initStability(_ g: Rating) -> Double { max(w[g.rawValue - 1], 0.1) }
    static func initDifficulty(_ g: Rating) -> Double { roundTo(w[4] - exp(Double(g.rawValue - 1) * w[5]) + 1) }

    static func nextDifficulty(_ d: Double, _ g: Rating) -> Double {
        let delta = -w[6] * Double(g.rawValue - 3)
        let next = d + roundTo(delta * (10 - d) / 9)
        return clamp(roundTo(w[7] * initDifficulty(.easy) + (1 - w[7]) * next), 1, 10)
    }

    static func nextRecallStability(_ d: Double, _ s: Double, _ r: Double, _ g: Rating) -> Double {
        let hard = g == .hard ? w[15] : 1, easy = g == .easy ? w[16] : 1
        return roundTo(clamp(s * (1 + exp(w[8]) * (11 - d) * pow(s, -w[9]) * (exp((1 - r) * w[10]) - 1) * hard * easy),
                             sMin, 36_500))
    }

    static func nextForgetStability(_ d: Double, _ s: Double, _ r: Double) -> Double {
        roundTo(clamp(w[11] * pow(d, -w[12]) * (pow(s + 1, w[13]) - 1) * exp((1 - r) * w[14]), sMin, 36_500))
    }

    static func nextState(_ d: Double, _ s: Double, _ t: Double, _ g: Rating, _ r: Double?) -> (d: Double, s: Double) {
        if d == 0 && s == 0 { return (clamp(initDifficulty(g), 1, 10), initStability(g)) }
        let r = r ?? forgettingCurve(t, s)
        let newS: Double
        if g == .again {
            newS = clamp(roundTo(s), sMin, nextForgetStability(d, s, r))
        } else {
            newS = nextRecallStability(d, s, r, g)
        }
        return (nextDifficulty(d, g), newS)
    }

    static func nextInterval(_ s: Double) -> Double { min(max(1, jsRound(s * intervalModifier)), maximumInterval) }

    /// Days between two instants by UTC calendar date
    static func calendarDays(_ last: Millis, _ now: Millis) -> Int {
        Int((Double(now) / Double(day)).rounded(.down)) - Int((Double(last) / Double(day)).rounded(.down))
    }

    /// The card after a review at `now` with grade `g`.
    static func next(_ card: Card, _ now: Millis, _ g: Rating) -> Card {
        let interval = card.reviewed && card.lastReview != nil ? Double(calendarDays(card.lastReview!, now)) : 0
        let t = card.reviewed ? interval : 0
        let r = card.reviewed ? forgettingCurve(interval, card.stability) : nil
        let grades: [Rating] = [.again, .hard, .good, .easy]
        let states = grades.map { nextState(card.difficulty, card.stability, t, $0, r) }
        var ivl = states.map { nextInterval($0.s) }
        ivl[0] = min(ivl[0], ivl[1])
        ivl[1] = max(ivl[1], ivl[0] + 1)
        ivl[2] = max(ivl[2], ivl[1] + 1)
        ivl[3] = max(ivl[3], ivl[2] + 1)
        let i = g.rawValue - 1
        return Card(due: now + Int(ivl[i]) * Int(day), stability: states[i].s, difficulty: states[i].d, reviewed: true,
                    lastReview: now)
    }

    static func retrievability(_ card: Card, _ now: Millis) -> Double {
        guard card.reviewed, let last = card.lastReview else { return 0 }
        let t = max((Double(now - last) / Double(day)).rounded(.down), 0)
        return forgettingCurve(t, roundTo(card.stability))
    }
}

// MARK: Concept progress

public enum MasteryPolicy {
    public static let distinctChecks = 2
    public static let delay: Millis = 86_400_000
}

public enum Mastery: String, Sendable {
    case new = "New", learning = "Learning", demonstrated = "Demonstrated", needsReview = "Needs review"
}

public struct ConceptProgress: Hashable, Sendable {
    public var state: TopicState
    public var mastery: Mastery
    public var reason: String
    /// Lifetime counts of graded lesson checks. Challenges are separate evidence.
    public var attempts = 0
    public var correct = 0
    public var unsure = 0
    /// Consecutive incorrect checks or challenge misses
    public var misses = 0
    /// Confident passes on distinct questions since the last error or unsure answer
    public var distinct = 0
    public var delayed = false
    /// Earliest active review and its estimated recall, distinct from mastery
    public var dueAt: Millis?
    public var recall: Double?
    /// A complementary check on a different item
    public var independentAt: Millis?
    /// Serve this exact item for a review
    public var reviewId: String?
    /// Exclude this prompt when asking for independent evidence
    public var avoidId: String?
    /// Lower means more urgent
    public var priority: Double
}

/// A topic by name and unit, or by name alone for older records
public enum Target {
    case topic(unit: String, topic: String)
    case name(String)

    init(_ t: TopicPack) { self = .topic(unit: t.unit, topic: t.topic) }
}

func matches(_ target: Target, topic: String, unit: String?) -> Bool {
    switch target {
    case .name(let n): n == topic
    case .topic(let u, let t): t == topic && unit == u
    }
}

/// A skip test asks about lessons not taught yet, so a miss there is not a mistake to recheck.
func isSkipTest(_ examId: String) -> Bool { examId.hasPrefix("skip:") }

private struct Evidence {
    var questionId: String
    var at: Millis
    var right: Bool
    var sure: Bool
    var challenge = false
}

private func history(_ study: Study, _ target: Target) -> [Evidence] {
    var events = study.results.filter { matches(target, topic: $0.topic, unit: $0.unit) }
        .map { Evidence(questionId: $0.questionId, at: $0.at, right: $0.right, sure: $0.sure) }
    for e in study.exams where !isSkipTest(e.id) {
        for a in e.answers where !a.right && matches(target, topic: a.topic, unit: a.unit) {
            events.append(Evidence(questionId: a.id, at: e.at, right: false, sure: false, challenge: true))
        }
    }
    let rank = { (e: Evidence) in !e.right ? 2 : !e.sure ? 1 : 0 }
    return events.stableSorted { a, b in
        if a.at != b.at { return a.at < b.at }
        if rank(a) != rank(b) { return rank(a) < rank(b) }
        return jsLess(a.questionId, b.questionId)
    }
}

private func schedule(_ events: [Evidence], _ now: Millis, _ ids: Set<String>?) -> (dueAt: Millis?, recall: Double?, id: String?) {
    var order: [String] = []
    var cards: [String: FSRS.Card] = [:]
    for e in events {
        if let ids, !ids.contains(e.questionId) { continue }
        let card = cards[e.questionId] ?? { order.append(e.questionId); return FSRS.Card(due: e.at) }()
        let grade: FSRS.Rating = !e.right ? .again : e.sure ? .good : .hard
        cards[e.questionId] = FSRS.next(card, e.at, grade)
    }
    var dueAt: Millis?, recall: Double?, id: String?
    for key in order {
        let card = cards[key]!
        if let d = dueAt, card.due >= d { continue }
        dueAt = card.due
        id = key
        recall = FSRS.retrievability(card, now)
    }
    return (dueAt, recall, id)
}

/// Replays recorded evidence. No schedule is stored, so nothing needs syncing or migrating.
public func conceptProgress(_ study: Study, _ target: Target, _ now: Millis, _ checks: [String]? = nil) -> ConceptProgress {
    let events = history(study, target)
    let available = checks.map(Set.init)
    let (dueAt, recall, id) = schedule(events, now, available)
    var passed = Set<String>()
    var first: Evidence?, alternative: Evidence?
    var delayed = false
    var misses = 0, attempts = 0, correct = 0, unsure = 0
    var everPassed = false
    for e in events {
        if !e.challenge {
            attempts += 1
            if e.right { correct += 1 }
            if !e.sure { unsure += 1 }
        }
        misses = e.right ? 0 : misses + 1
        if !e.right || !e.sure {
            first = nil; alternative = nil
            passed.removeAll()
            delayed = false
            continue
        }
        everPassed = true
        if first == nil { first = e }
        passed.insert(e.questionId)
        if e.questionId != first!.questionId && alternative == nil { alternative = e }
        let prior = e.questionId == first!.questionId ? alternative : first
        if let prior, e.at - prior.at >= MasteryPolicy.delay { delayed = true }
    }
    let demonstrated = delayed && passed.count >= MasteryPolicy.distinctChecks
    let initialId = first?.questionId
    let independentAt: Millis? = first != nil && !demonstrated && (checks?.contains { $0 != initialId } ?? false)
        ? first!.at + MasteryPolicy.delay : nil
    var p = ConceptProgress(state: .new, mastery: .new, reason: "", attempts: attempts, correct: correct, unsure: unsure,
                            misses: misses, distinct: passed.count, delayed: delayed, dueAt: dueAt, recall: recall,
                            independentAt: independentAt, reviewId: nil, avoidId: nil, priority: 4)
    guard let latest = events.last else {
        p.reason = "Start with a prediction, then test a new idea."
        return p
    }
    if !latest.right || !latest.sure {
        let weak = misses >= 2
        p.reason = weak ? "Several misses. Review two worked examples, then check again."
            : latest.challenge ? "Recheck after a miss in a challenge."
            : latest.right ? "Recheck after an unsure answer. Use another example to verify your reasoning."
            : latest.sure ? "Recheck after a miss you felt sure about."
            : "Recheck after a miss. Try another explanation."
        p.priority = weak && !everPassed ? 5 : latest.sure ? 0 : latest.right ? 1.5 : 1
        let overdue = dueAt.map { now >= $0 } ?? false
        p.state = weak ? .weak : .learning
        p.mastery = .needsReview
        p.reviewId = overdue ? id : nil
        p.avoidId = overdue ? nil : latest.questionId
        return p
    }
    if let d = dueAt, now >= d {
        p.state = .due; p.mastery = .needsReview; p.priority = 2 + (recall ?? 1); p.reviewId = id
        p.reason = "FSRS review due. Recall this question before moving on."
        return p
    }
    if let i = independentAt, now >= i {
        p.state = .due; p.mastery = .learning; p.priority = 3.5; p.avoidId = initialId
        p.reason = "Independent check due. Apply the idea to a different question after a day."
        return p
    }
    p.reason = demonstrated ? "Confident answers on different questions at least a day apart."
        : independentAt != nil ? "A different question after a day can confirm this concept."
        : "A second distinct question is needed to demonstrate this concept."
    p.state = .known; p.priority = .infinity; p.mastery = demonstrated ? .demonstrated : .learning
    return p
}

public func conceptProgress(_ study: Study, _ topic: TopicPack, _ now: Millis, _ checks: [String]? = nil) -> ConceptProgress {
    conceptProgress(study, Target(topic), now, checks)
}
