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
    public var topic: String
    public var questionId: String
    public var right: Bool
    public var sure: Bool
    public var at: Millis

    public init(topic: String, questionId: String, right: Bool, sure: Bool, at: Millis) {
        self.topic = topic; self.questionId = questionId; self.right = right; self.sure = sure; self.at = at
    }
}

public struct ExamAnswer: Codable, Hashable, Sendable {
    public var id: String
    public var topic: String
    public var right: Bool

    public init(id: String, topic: String, right: Bool) { self.id = id; self.topic = topic; self.right = right }
}

/// One sitting of a boss, tower or castle: each question and whether it was answered right
public struct ExamResult: Codable, Hashable, Sendable {
    public var id: String
    public var at: Millis
    public var answers: [ExamAnswer]

    public init(id: String, at: Millis, answers: [ExamAnswer]) { self.id = id; self.at = at; self.answers = answers }
}

public struct Study: Codable, Hashable, Sendable {
    /// One per finished round, oldest first
    public var results: [CheckResult]
    /// Card ids in the order they were shown
    public var shown: [String]
    /// Bosses, towers and the castle taken on the map. Missing in records saved before the map.
    public var exams: [ExamResult]

    public init(results: [CheckResult] = [], shown: [String] = [], exams: [ExamResult] = []) {
        self.results = results; self.shown = shown; self.exams = exams
    }

    enum CodingKeys: String, CodingKey { case results, shown, exams }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        results = try c.decode([CheckResult].self, forKey: .results)
        shown = try c.decode([String].self, forKey: .shown)
        exams = try c.decodeIfPresent([ExamResult].self, forKey: .exams) ?? []
    }
}

public extension Study {
    static let empty = Study()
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
