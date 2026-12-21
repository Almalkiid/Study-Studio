import Foundation

/// Times are milliseconds since 1970, as the web app stores them, so backups move between the two unchanged.
public typealias Millis = Int

public func nowMillis() -> Millis { Int((Date().timeIntervalSince1970 * 1000).rounded()) }

/// A source of numbers in [0, 1), so tests can fix the draw.
public typealias Random = () -> Double

public let systemRandom: Random = { Double.random(in: 0..<1) }

// MARK: Question bank (from a Test Prep Studio question file)

public struct Question: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var section: String
    public var topic: String
    public var unit: String
    public var text: String
    public var options: [String]
    /// Index of the correct option
    public var answer: Int
    public var explanation: String

    public init(id: String, section: String, topic: String, unit: String, text: String, options: [String], answer: Int, explanation: String) {
        self.id = id; self.section = section; self.topic = topic; self.unit = unit
        self.text = text; self.options = options; self.answer = answer; self.explanation = explanation
    }
}

public struct Section: Codable, Hashable, Sendable {
    public var name: String
    /// Share of the real exam; only the proportions matter
    public var weight: Double

    public init(name: String, weight: Double) { self.name = name; self.weight = weight }
}

public struct Bank: Codable, Hashable, Sendable {
    public var name: String
    public var sections: [Section]
    public var questions: [Question]

    public init(name: String, sections: [Section], questions: [Question]) {
        self.name = name; self.sections = sections; self.questions = questions
    }
}

// MARK: Study record

/// The answer to a round's one check question.
public struct CheckResult: Codable, Hashable, Sendable {
    /// Tells apart identical answers recorded at the same instant on two devices. Missing on older records.
    public var eventId: String?
    public var topic: String
    public var questionId: String
    /// Missing on records saved before courses could repeat topic names
    public var unit: String?
    /// The round's card ids. Missing on older records, whose cards are only in `Study.shown`.
    public var shown: [String]?
    public var right: Bool
    public var sure: Bool
    public var at: Millis

    public init(eventId: String? = nil, topic: String, questionId: String, unit: String? = nil, shown: [String]? = nil,
                right: Bool, sure: Bool, at: Millis) {
        self.eventId = eventId; self.topic = topic; self.questionId = questionId; self.unit = unit; self.shown = shown
        self.right = right; self.sure = sure; self.at = at
    }
}

public struct ExamAnswer: Codable, Hashable, Sendable {
    public var id: String
    public var topic: String
    public var unit: String?
    public var right: Bool

    public init(id: String, topic: String, unit: String? = nil, right: Bool) {
        self.id = id; self.topic = topic; self.unit = unit; self.right = right
    }
}

/// One sitting of a boss, tower or castle: each question and whether it was answered right
public struct ExamResult: Codable, Hashable, Sendable {
    public var eventId: String?
    public var id: String
    public var at: Millis
    public var answers: [ExamAnswer]

    public init(eventId: String? = nil, id: String, at: Millis, answers: [ExamAnswer]) {
        self.eventId = eventId; self.id = id; self.at = at; self.answers = answers
    }
}

public struct Study: Codable, Hashable, Sendable {
    /// Ungraded evidence (teach-backs, cases, imported summaries) and prerequisite links. Never replayed as checks.
    public var signals: [Signal]
    /// One per finished round, oldest first
    public var results: [CheckResult]
    /// Card ids in the order they were shown
    public var shown: [String]
    /// Bosses, towers and the castle taken on the map. Missing in records saved before the map.
    public var exams: [ExamResult]

    public init(results: [CheckResult] = [], shown: [String] = [], exams: [ExamResult] = [], signals: [Signal] = []) {
        self.results = results; self.shown = shown; self.exams = exams; self.signals = signals
    }

    enum CodingKeys: String, CodingKey { case results, shown, exams, signals }

    /// The same checks as the web app: a record that fails any of them is refused whole.
    public init(from decoder: Decoder) throws {
        let value = try JSONValue(from: decoder)
        guard let study = validateStudy(value) else {
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Not a study record"))
        }
        self = study
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(results, forKey: .results)
        try c.encode(shown, forKey: .shown)
        try c.encode(exams, forKey: .exams)
        if !signals.isEmpty { try c.encode(signals, forKey: .signals) }
    }
}

public extension Study {
    static let empty = Study()
}

private let eventPattern = try! NSRegularExpression(pattern: "^[0-9a-f]{32}$")

func isEventId(_ s: String) -> Bool {
    eventPattern.firstMatch(in: s, range: NSRange(location: 0, length: (s as NSString).length)) != nil
}

/// A number JavaScript accepts as a date
func timeValue(_ v: JSONValue?) -> Millis? {
    guard let n = v?.number, n.isFinite, abs(n) <= 8.64e15, n == n.rounded() else { return nil }
    return Int(n)
}

private func optionalString(_ v: JSONValue?) -> (ok: Bool, value: String?) {
    guard let v else { return (true, nil) }
    if let s = v.string { return (true, s) }
    return (false, nil)
}

private func strings(_ v: JSONValue?) -> [String]? {
    guard let a = v?.array else { return nil }
    var out: [String] = []
    for x in a { guard let s = x.string else { return nil }; out.append(s) }
    return out
}

private func eventIdOf(_ v: JSONValue) -> (ok: Bool, value: String?) {
    guard let e = v["eventId"] else { return (true, nil) }
    guard let s = e.string, isEventId(s) else { return (false, nil) }
    return (true, s)
}

private func readResult(_ v: JSONValue) -> CheckResult? {
    guard v.isObject else { return nil }
    let event = eventIdOf(v), unit = optionalString(v["unit"])
    guard event.ok, unit.ok, let topic = v["topic"]?.string, let questionId = v["questionId"]?.string,
          let at = timeValue(v["at"]), let right = v["right"]?.bool, let sure = v["sure"]?.bool else { return nil }
    var shown: [String]?
    if let s = v["shown"] { guard let list = strings(s) else { return nil }; shown = list }
    return CheckResult(eventId: event.value, topic: topic, questionId: questionId, unit: unit.value, shown: shown,
                       right: right, sure: sure, at: at)
}

private func readExam(_ v: JSONValue) -> ExamResult? {
    guard v.isObject else { return nil }
    let event = eventIdOf(v)
    guard event.ok, let id = v["id"]?.string, let at = timeValue(v["at"]), let list = v["answers"]?.array else { return nil }
    var answers: [ExamAnswer] = []
    for a in list {
        let unit = optionalString(a["unit"])
        guard a.isObject, unit.ok, let aid = a["id"]?.string, let topic = a["topic"]?.string, let right = a["right"]?.bool
        else { return nil }
        answers.append(ExamAnswer(id: aid, topic: topic, unit: unit.value, right: right))
    }
    return ExamResult(eventId: event.value, id: id, at: at, answers: answers)
}

/// The checks that protect the store and every transfer. nil when anything is malformed.
public func validateStudy(_ value: JSONValue?) -> Study? {
    guard let value, value.isObject, let rawResults = value["results"]?.array, let shown = strings(value["shown"])
    else { return nil }
    var results: [CheckResult] = []
    for r in rawResults { guard let ok = readResult(r) else { return nil }; results.append(ok) }
    var exams: [ExamResult] = []
    if let e = value["exams"] {
        guard let list = e.array else { return nil }
        for x in list { guard let ok = readExam(x) else { return nil }; exams.append(ok) }
    }
    // Rounds with card ids must account for the tail of the flat history.
    let tail = results.flatMap { $0.shown ?? [] }
    let offset = shown.count - tail.count
    if offset < 0 || tail.enumerated().contains(where: { $0.element != shown[offset + $0.offset] }) { return nil }
    var signals: [Signal] = []
    if let s = value["signals"] { guard let parsed = parseSignals(s) else { return nil }; signals = parsed }
    return Study(results: results, shown: shown, exams: exams, signals: signals)
}

// MARK: Small helpers shared by the engine

/// Fisher–Yates with the given source, matching the web app's draw.
func shuffled<T>(_ items: [T], _ random: Random) -> [T] {
    var out = items
    var i = out.count - 1
    while i > 0 {
        let j = Int((random() * Double(i + 1)).rounded(.down))
        out.swapAt(i, min(j, i))
        i -= 1
    }
    return out
}

extension Array {
    /// A sort that keeps equal items in their order, as JavaScript's does.
    func stableSorted(by less: (Element, Element) -> Bool) -> [Element] {
        enumerated().sorted { a, b in
            if less(a.element, b.element) { return true }
            if less(b.element, a.element) { return false }
            return a.offset < b.offset
        }.map(\.element)
    }
}

extension Sequence where Element: Hashable {
    /// Each item once, in the order first seen.
    func uniqued() -> [Element] {
        var seen = Set<Element>()
        return filter { seen.insert($0).inserted }
    }
}
