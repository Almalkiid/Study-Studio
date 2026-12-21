import Foundation

/// Coaching evidence belongs to a course. It is never replayed as a graded check.
public enum SignalKind: String, Codable, Sendable {
    /// A learner's own prerequisite link between two topics
    case link
    /// A two-decision case and the learner's reflection on it
    case caseStudy = "case"
    /// A teach-back self-rating
    case teach
    /// Topic summaries imported from Test Prep Studio or Flashcard Studio
    case test, flash
}

public enum CaseReason: String, Codable, CaseIterable, Sendable {
    case concept, method, reading, guess, unsure, clear
}

public enum TeachRating: String, Codable, CaseIterable, Sendable {
    case retry, partial, clear

    public var label: String {
        switch self {
        case .retry: "Needs work"
        case .partial: "Partly clear"
        case .clear: "Clear"
        }
    }
}

public struct Signal: Hashable, Sendable, Codable {
    public var eventId: String
    public var at: Millis
    public var unit: String
    public var topic: String
    public var kind: SignalKind
    // link
    public var prerequisiteUnit: String?
    public var prerequisiteTopic: String?
    public var active: Bool?
    // case
    public var caseId: String?
    public var right: Bool?
    public var reason: CaseReason?
    // teach
    public var mode: String?
    public var rating: TeachRating?
    // test and flash
    public var attempted: Int?
    /// nil for flashcards, which have no right answer
    public var correct: Int?
    public var unsure: Int?
    public var observedAt: Millis?
    public var flagged: Int?

    public init(eventId: String, at: Millis, unit: String, topic: String, kind: SignalKind) {
        self.eventId = eventId; self.at = at; self.unit = unit; self.topic = topic; self.kind = kind
    }

    public static func teach(unit: String, topic: String, rating: TeachRating, at: Millis, eventId: String) -> Signal {
        var s = Signal(eventId: eventId, at: at, unit: unit, topic: topic, kind: .teach)
        s.mode = "self"; s.rating = rating
        return s
    }

    public static func caseStudy(unit: String, topic: String, caseId: String, right: Bool, reason: CaseReason,
                                 at: Millis, eventId: String) -> Signal {
        var s = Signal(eventId: eventId, at: at, unit: unit, topic: topic, kind: .caseStudy)
        s.caseId = caseId; s.right = right; s.reason = reason
        return s
    }

    /// The fields in the web app's order, so conflicting copies of one event resolve the same way on every device.
    var js: JS {
        var o: [(String, JS)] = [("eventId", .string(eventId)), ("at", .int(at)), ("unit", .string(unit)),
                                 ("topic", .string(topic)), ("kind", .string(kind.rawValue))]
        switch kind {
        case .link:
            o += [("prerequisiteUnit", .opt(prerequisiteUnit)), ("prerequisiteTopic", .opt(prerequisiteTopic)),
                  ("active", .bool(active ?? false))]
        case .caseStudy:
            o += [("caseId", .opt(caseId)), ("right", .bool(right ?? false)), ("reason", .opt(reason?.rawValue))]
        case .teach:
            o += [("mode", .opt(mode)), ("rating", .opt(rating?.rawValue))]
        case .test, .flash:
            o += [("attempted", .int(attempted ?? 0)), ("correct", correct.map(JS.int) ?? .null),
                  ("unsure", .int(unsure ?? 0)), ("observedAt", .int(observedAt ?? 0))]
            if let flagged { o.append(("flagged", .int(flagged))) }
        }
        return .object(o)
    }

    enum CodingKeys: String, CodingKey {
        case eventId, at, unit, topic, kind, prerequisiteUnit, prerequisiteTopic, active, caseId, right, reason, mode,
             rating, attempted, correct, unsure, observedAt, flagged
    }

    public init(from decoder: Decoder) throws {
        guard let s = readSignal(try JSONValue(from: decoder)) else {
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Not a signal"))
        }
        self = s
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(eventId, forKey: .eventId)
        try c.encode(at, forKey: .at)
        try c.encode(unit, forKey: .unit)
        try c.encode(topic, forKey: .topic)
        try c.encode(kind, forKey: .kind)
        switch kind {
        case .link:
            try c.encode(prerequisiteUnit, forKey: .prerequisiteUnit)
            try c.encode(prerequisiteTopic, forKey: .prerequisiteTopic)
            try c.encode(active, forKey: .active)
        case .caseStudy:
            try c.encode(caseId, forKey: .caseId)
            try c.encode(right, forKey: .right)
            try c.encode(reason, forKey: .reason)
        case .teach:
            try c.encode(mode, forKey: .mode)
            try c.encode(rating, forKey: .rating)
        case .test, .flash:
            try c.encode(attempted, forKey: .attempted)
            if let correct { try c.encode(correct, forKey: .correct) } else { try c.encodeNil(forKey: .correct) }
            try c.encode(unsure, forKey: .unsure)
            try c.encode(observedAt, forKey: .observedAt)
            try c.encodeIfPresent(flagged, forKey: .flagged)
        }
    }
}

private func isName(_ v: JSONValue?) -> String? {
    guard let s = v?.string, !s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
    return s
}

private func count(_ v: JSONValue?) -> Int? {
    guard let n = v?.number, n.isFinite, n >= 0, n == n.rounded(), n <= 9_007_199_254_740_991 else { return nil }
    return Int(n)
}

/// Whitelists fields at the boundary, as the web app does. nil for anything malformed.
public func readSignal(_ row: JSONValue) -> Signal? {
    guard row.isObject, let eventId = row["eventId"]?.string, isEventId(eventId), let at = timeValue(row["at"]),
          let unit = row["unit"]?.string, let topic = row["topic"]?.string,
          let kindText = row["kind"]?.string, let kind = SignalKind(rawValue: kindText) else { return nil }
    var s = Signal(eventId: eventId, at: at, unit: unit, topic: topic, kind: kind)
    switch kind {
    case .link:
        guard let pu = row["prerequisiteUnit"]?.string, let pt = row["prerequisiteTopic"]?.string,
              let active = row["active"]?.bool, !(pt == topic && pu == unit) else { return nil }
        s.prerequisiteUnit = pu; s.prerequisiteTopic = pt; s.active = active
    case .caseStudy:
        guard let caseId = isName(row["caseId"]), let right = row["right"]?.bool,
              let reason = row["reason"]?.string.flatMap(CaseReason.init(rawValue:)) else { return nil }
        s.caseId = caseId; s.right = right; s.reason = reason
    case .teach:
        guard let mode = row["mode"]?.string, mode == "ai" || mode == "self",
              let rating = row["rating"]?.string.flatMap(TeachRating.init(rawValue:)) else { return nil }
        s.mode = mode; s.rating = rating
    case .test, .flash:
        guard let attempted = count(row["attempted"]), attempted > 0, let unsure = count(row["unsure"]), unsure <= attempted,
              let observedAt = timeValue(row["observedAt"]) else { return nil }
        let rawCorrect = row["correct"]
        var correct: Int?
        if case .null? = rawCorrect { correct = nil } else {
            guard let c = count(rawCorrect), c <= attempted else { return nil }
            correct = c
        }
        var flagged: Int?
        if let f = row["flagged"] { guard let n = count(f), n <= attempted else { return nil }; flagged = n }
        if kind == .flash { guard correct == nil, unsure == 0 else { return nil } }
        else { guard correct != nil, flagged == nil else { return nil } }
        s.attempted = attempted; s.correct = correct; s.unsure = unsure; s.observedAt = observedAt; s.flagged = flagged
    }
    return s
}

/// One copy of each event, oldest first. Conflicting versions of one event id resolve identically on both devices.
public func mergeSignals(_ a: [Signal], _ b: [Signal]) -> [Signal] {
    var order: [String] = []
    var unique: [String: (Signal, String)] = [:]
    for event in a + b {
        let text = event.js.text
        if let existing = unique[event.eventId] {
            if jsLess(existing.1, text) { unique[event.eventId] = (event, text) }
        } else {
            order.append(event.eventId)
            unique[event.eventId] = (event, text)
        }
    }
    return order.map { unique[$0]!.0 }.stableSorted { x, y in x.at != y.at ? x.at < y.at : jsLess(x.eventId, y.eventId) }
}

func parseSignals(_ value: JSONValue) -> [Signal]? {
    guard let list = value.array else { return nil }
    var out: [Signal] = []
    for entry in list { guard let s = readSignal(entry) else { return nil }; out.append(s) }
    return mergeSignals(out, [])
}

private func snapshotKey(_ s: Signal) -> String { JS.array([.string(s.kind.rawValue), .string(s.unit), .string(s.topic)]).text }

/// The newest imported summary per topic and app. Source time comes before import time, so an old backup cannot
/// overwrite newer work.
public func latestSnapshots(_ history: [Signal]) -> [Signal] {
    var order: [String] = []
    var latest: [String: Signal] = [:]
    for s in history where s.kind == .test || s.kind == .flash {
        let key = snapshotKey(s)
        guard let prev = latest[key] else { order.append(key); latest[key] = s; continue }
        var diff = (s.observedAt ?? 0) - (prev.observedAt ?? 0)
        if diff == 0 { diff = (s.attempted ?? 0) - (prev.attempted ?? 0) }
        if diff == 0 { diff = s.at - prev.at }
        if diff == 0 { diff = jsLess(prev.eventId, s.eventId) ? 1 : -1 }
        if diff > 0 { latest[key] = s }
    }
    return order.map { latest[$0]! }
}

public func studioNeedsWork(_ row: Signal) -> Bool {
    if row.kind == .flash { return (row.flagged ?? 0) > 0 }
    return (row.unsure ?? 0) > 0 || (row.correct.map { $0 < (row.attempted ?? 0) } ?? false)
}

public func studioSummary(_ row: Signal) -> String {
    if row.kind == .test {
        return "\(row.correct.map(String.init) ?? "null")/\(row.attempted ?? 0) correct on first try · \(row.unsure ?? 0) unsure"
    }
    let n = row.attempted ?? 0
    return "\(n) reviewed card\(n == 1 ? "" : "s") · \(row.flagged ?? 0) relearning or marked as leeches"
}

/// A new random event id, 32 hex digits
public func newEventId() -> String {
    (0..<16).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined()
}
