import Foundation

// MARK: Progress backup

private let progressFormat = "study-studio-progress"

private struct ProgressFileBody: Codable {
    var format: String
    var schemaVersion: Int
    var exportedAt: String
    var study: Study
}

/// The progress backup: the study record only, never the question bank or the card packs.
public func progressFile(_ study: Study, _ now: Millis) -> Data {
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let body = ProgressFileBody(format: progressFormat, schemaVersion: 1,
                                exportedAt: iso.string(from: Date(timeIntervalSince1970: Double(now) / 1000)), study: study)
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    return (try? encoder.encode(body)) ?? Data()
}

private struct ProgressHead: Decodable {
    var format: String?
    var schemaVersion: Int?
}

/// Reads a progress backup. nil when the data is not one.
public func readProgressFile(_ data: Data) -> Study? {
    guard let head = try? JSONDecoder().decode(ProgressHead.self, from: data),
          head.format == progressFormat, head.schemaVersion == 1,
          let body = try? JSONDecoder().decode(ProgressFileBody.Loose.self, from: data) else { return nil }
    return body.study
}

private extension ProgressFileBody {
    /// The same file without the export time, which is not needed to restore.
    struct Loose: Decodable { var study: Study }
}

/// Adds what `b` has and `a` lacks; nothing in `a` is dropped, and merging the same file again changes nothing.
public func mergeStudy(_ a: Study, _ b: Study) -> Study {
    func union<T>(_ x: [T], _ y: [T], key: (T) -> String, at: (T) -> Millis) -> [T] {
        var seen = Set(x.map(key))
        let added = y.filter { seen.insert(key($0)).inserted }
        return (x + added).stableSorted { at($0) < at($1) }
    }
    var shown = Set(a.shown)
    return Study(
        results: union(a.results, b.results, key: { "\($0.topic)\n\($0.questionId)\n\($0.at)" }, at: \.at),
        shown: a.shown + b.shown.filter { shown.insert($0).inserted },
        exams: union(a.exams, b.exams, key: { "\($0.id)\n\($0.at)" }, at: \.at)
    )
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
