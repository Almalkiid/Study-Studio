import Foundation

/// The question bank, the study record and the card pack, kept as JSON files in the app's own folder.
/// After a failed read nothing is saved, so a record that could not be read is never overwritten.
final class Storage {
    struct Loaded {
        var bank: Bank?
        var study: Study
        var pack: Pack?
        var readFailed: Bool
    }

    private let folder: URL
    private var writable = true

    init(folder: URL? = nil) {
        let base = folder ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("StudyStudio", isDirectory: true)
        self.folder = base
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
    }

    private func url(_ name: String) -> URL { folder.appendingPathComponent("\(name).json") }

    /// nil when the file is not there; throws when it is there but cannot be read.
    private func read<T: Decodable>(_ type: T.Type, _ name: String) throws -> T? {
        let u = url(name)
        guard FileManager.default.fileExists(atPath: u.path) else { return nil }
        return try JSONDecoder().decode(T.self, from: Data(contentsOf: u))
    }

    private func write<T: Encodable>(_ value: T, _ name: String) throws {
        guard writable else { throw CocoaError(.fileWriteNoPermission) }
        let data = try JSONEncoder().encode(value)
        try data.write(to: url(name), options: [.atomic, .completeFileProtection])
    }

    func load() -> Loaded {
        do {
            let bank = try read(Bank.self, "bank").map(withFullNames)
            let study = try read(Study.self, "study") ?? .empty
            let pack = try read(Pack.self, "pack")
            return Loaded(bank: bank, study: study, pack: pack, readFailed: false)
        } catch {
            writable = false
            return Loaded(bank: nil, study: .empty, pack: nil, readFailed: true)
        }
    }

    func saveStudy(_ study: Study) { try? write(study, "study") }
    func saveBank(_ bank: Bank) { try? write(bank, "bank") }
    /// Throws when it cannot save, so the caller can say the pack was not kept.
    func savePack(_ pack: Pack) throws { try write(pack, "pack") }
}
