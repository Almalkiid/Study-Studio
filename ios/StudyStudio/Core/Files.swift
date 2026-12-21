import Foundation

// MARK: Progress backup

private let progressFormat = "study-studio-progress"
/// Backups from before courses were separated belong to personal study.
public let personalSubject = "personal"

private struct ProgressFileBody: Encodable {
    var format: String
    var schemaVersion: Int
    var subject: String
    var exportedAt: String
    var study: Study
}

/// The progress backup: the study record only, never the question bank or the card packs.
public func progressFile(_ study: Study, _ now: Millis, subject: String = personalSubject) -> Data {
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let body = ProgressFileBody(format: progressFormat, schemaVersion: 1, subject: subject,
                                exportedAt: iso.string(from: Date(timeIntervalSince1970: Double(now) / 1000)), study: study)
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    return (try? encoder.encode(body)) ?? Data()
}

/// Reads a progress backup for one course. nil when the data is not one, or belongs to another course.
public func readProgressFile(_ data: Data, subject: String = personalSubject) -> Study? {
    guard let file = try? JSONDecoder().decode(JSONValue.self, from: data), file.isObject,
          file["format"]?.string == progressFormat, file["schemaVersion"]?.number == 1 else { return nil }
    let own: String?
    switch file["subject"] {
    case nil: own = personalSubject
    case .string(let s)?: own = s
    default: own = nil
    }
    guard own == subject else { return nil }
    return validateStudy(file["study"])
}

/// Keeps independent answers even when two devices recorded them in the same millisecond.
private func union<T>(_ a: [T], _ b: [T], at: (T) -> Millis, key: (T) -> String) -> [T] {
    var order: [String] = []
    var events: [String: T] = [:]
    for history in [a, b] {
        var counts: [String: Int] = [:]
        for event in history {
            let id = key(event)
            let n = counts[id] ?? 0
            counts[id] = n + 1
            let k = "\(n):\(id)"
            if events[k] == nil { order.append(k) }
            events[k] = event
        }
    }
    return order.map { ($0, events[$0]!) }
        .stableSorted { x, y in at(x.1) != at(y.1) ? at(x.1) < at(y.1) : jsLess(x.0, y.0) }.map(\.1)
}

/// Older exports have only an ordered list of card ids, not linked to rounds.
private func legacyCards(_ study: Study) -> [String] {
    let linked = study.results.reduce(0) { $0 + ($1.shown?.count ?? 0) }
    return Array(study.shown.prefix(study.shown.count - linked))
}

/// Keeps both older sequences, replays included. The longer one is the base, so importing a part again changes nothing.
private func mergeLegacy(_ a: [String], _ b: [String]) -> [String] {
    if a.isEmpty || b.isEmpty { return a + b }
    if a.count < b.count || (a.count == b.count && jsLess(JS.strings(b).text, JS.strings(a).text)) { return mergeLegacy(b, a) }
    var last: [String: Int] = [:]
    for (i, id) in a.enumerated() { last[id] = i }
    var out: [String] = []
    var j = 0
    for i in a.indices {
        while j < b.count && (last[b[j]] ?? -1) < i { out.append(b[j]); j += 1 }
        if j < b.count && a[i] == b[j] { j += 1 }
        out.append(a[i])
    }
    return out + b[j...]
}

private func resultKey(_ r: CheckResult) -> String {
    JS.array([.opt(r.eventId), .int(r.at), .opt(r.unit), .string(r.topic), .string(r.questionId), .bool(r.right),
              .bool(r.sure), .strings(r.shown)]).text
}

private func examKey(_ e: ExamResult) -> String {
    JS.array([.opt(e.eventId), .int(e.at), .string(e.id), .array(e.answers.map {
        .array([.string($0.id), .opt($0.unit), .string($0.topic), .bool($0.right)])
    })]).text
}

/// Merges each new round once, then replays card ids in time order. Merging the same file again changes nothing.
public func mergeStudy(_ a: Study, _ b: Study) -> Study {
    let results = union(a.results, b.results, at: \.at, key: resultKey)
    let legacy = mergeLegacy(legacyCards(a), legacyCards(b))
    return Study(results: results, shown: legacy + results.flatMap { $0.shown ?? [] },
                 exams: union(a.exams, b.exams, at: \.at, key: examKey),
                 signals: mergeSignals(a.signals, b.signals))
}

// MARK: Test Prep Studio question file

/// CIA Part 2: each section's share of the exam.
private let ciaPart2 = [
    (name: "Engagement Planning", weight: 50.0),
    (name: "Information Gathering, Analysis, and Evaluation", weight: 40.0),
    (name: "Engagement Supervision and Communication", weight: 10.0),
]

/// The first version of Test Prep Studio shortened two names, and banks saved then still have them.
private let shortNames = ["Information Gathering": ciaPart2[1].name, "Supervision": ciaPart2[2].name]

func fullName(_ section: String) -> String { shortNames[section] ?? section }

public func withFullNames(_ bank: Bank) -> Bank {
    guard bank.name == "CIA Part 2" else { return bank }
    var out = bank
    out.sections = bank.sections.map { Section(name: fullName($0.name), weight: $0.weight) }
    out.questions = bank.questions.map { var q = $0; q.section = fullName(q.section); return q }
    return out
}

private struct BackupAttempt: Decodable {
    var id: String
    var at: Double
    var right: Bool
}

private struct BackupSettings: Decodable { var setSize: Double }

private struct BackupProgress: Decodable {
    var attempts: [BackupAttempt]
    var settings: BackupSettings
}

private struct Backup: Decodable {
    var app: String
    var version: Int
    var bank: Bank
    var progress: BackupProgress
}

/// Reads a Test Prep Studio question file and returns its bank. nil when the data is not one.
public func readQuestionFile(_ data: Data) -> Bank? {
    guard let b = try? JSONDecoder().decode(Backup.self, from: data),
          b.app == "test-prep-studio", b.version == 1, !b.bank.questions.isEmpty,
          b.bank.questions.allSatisfy({ $0.answer >= 0 && $0.answer < $0.options.count }) else { return nil }
    return withFullNames(b.bank)
}

// MARK: Estimated exam score

/// An estimate on the CIA exam's scale, where 600 of 750 passes: each section counts as much as it does in the exam.
/// The IIA does not publish how right answers become a score. This takes 75% right as 600, and rounds down to a ten.
/// nil when the bank is not CIA Part 2 or a section has fewer than 10 answers.
public func examScore(_ bank: Bank, _ answers: [ExamAnswer]) -> Int? {
    guard bank.name == "CIA Part 2" else { return nil }
    var first: [String: Bool] = [:]
    for a in answers where first[a.id] == nil { first[a.id] = a.right }
    var sum = 0.0, weights = 0.0
    for s in bank.sections {
        let marks = bank.questions.filter { $0.section == s.name }.compactMap { first[$0.id] }
        if marks.count < 10 { return nil }
        sum += s.weight * Double(marks.filter { $0 }.count) / Double(marks.count)
        weights += s.weight
    }
    let share = sum / weights
    let points = share < 0.75 ? 250 + (share / 0.75) * 350 : 600 + ((share - 0.75) / 0.25) * 150
    return Int((points / 10 + 1e-9).rounded(.down)) * 10
}
