import Foundation
import UIKit

/// A folder the person linked once (in iCloud Drive, an Obsidian vault, or any Files location), remembered between launches.
/// It holds one folder per course:
///
///   Study Studio/
///     CIA Part 2/
///       Question banks/   a Test Prep Studio question file (.json)
///       Study packs/      card packs (.json), one or many, joined into one
///       Progress/         one progress file per device; every device reads them all and merges
///       Recordings/       cards read aloud (.m4a), each named by its text; copied to the device in the background
///     Another course/
///       …
///
/// A linked folder that is itself a course (it has "Question banks" or "Study packs" inside) is read as one course.
final class StudyFolder {
    struct CourseContents {
        /// The course folder's name, which is also its id
        var name: String
        var bank: Bank?
        var pack: Pack?
        /// Every device's progress for this course, merged
        var study: Study?
        var problems: [String]
        var packFiles: Int

        var id: String { name }
    }

    private static let bookmarkKey = "studyFolderBookmark"
    private let queue = DispatchQueue(label: "study-folder", qos: .utility)
    private(set) var url: URL?

    init() {
        if let data = UserDefaults.standard.data(forKey: Self.bookmarkKey) {
            var stale = false
            if let resolved = try? URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale) {
                url = resolved
                if stale { try? remember(resolved) }
            }
        }
    }

    var name: String? { url?.lastPathComponent }

    /// Remembers a folder picked in the Files dialog.
    func link(_ picked: URL) throws {
        let scoped = picked.startAccessingSecurityScopedResource()
        defer { if scoped { picked.stopAccessingSecurityScopedResource() } }
        try remember(picked)
        url = picked
    }

    func unlink() {
        UserDefaults.standard.removeObject(forKey: Self.bookmarkKey)
        url = nil
    }

    private func remember(_ u: URL) throws {
        let data = try u.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
        UserDefaults.standard.set(data, forKey: Self.bookmarkKey)
    }

    /// This device's own progress file name, so devices never write over each other.
    private var deviceFile: String {
        let key = "studyFolderDevice"
        if let id = UserDefaults.standard.string(forKey: key) { return "progress-\(id).json" }
        let model = UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "iphone"
        let id = "\(model)-\(UUID().uuidString.prefix(6).lowercased())"
        UserDefaults.standard.set(id, forKey: key)
        return "progress-\(id).json"
    }

    // MARK: Reading

    /// Reads every course in the folder, off the main thread. nil when no folder is linked.
    func load(completion: @escaping ([CourseContents]?) -> Void) {
        guard let root = url else { return completion(nil) }
        queue.async {
            let scoped = root.startAccessingSecurityScopedResource()
            defer { if scoped { root.stopAccessingSecurityScopedResource() } }
            let result = Self.courseFolders(in: root).map(Self.readCourse)
            DispatchQueue.main.async { completion(result) }
            Self.copyRecordings(from: root)
        }
    }

    private static let parts = ["Question banks", "Study packs", "Progress"]

    /// Where this device keeps the recordings of every course
    static let recordings = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("StudyStudio/recordings", isDirectory: true)
    /// Apart from the main queue, so a long first download never holds up courses or progress
    private static let recordingQueue = DispatchQueue(label: "study-recordings", qos: .utility)

    private static func size(_ u: URL) -> Int? { (try? u.resourceValues(forKeys: [.fileSizeKey]))?.fileSize }

    /// Copies recordings this device does not have yet, or that were made again since.
    private static func copyRecordings(from root: URL) {
        recordingQueue.async {
            let scoped = root.startAccessingSecurityScopedResource()
            defer { if scoped { root.stopAccessingSecurityScopedResource() } }
            let fm = FileManager.default
            try? fm.createDirectory(at: recordings, withIntermediateDirectories: true)
            for dir in courseFolders(in: root) {
                for file in files("m4a", in: dir.appendingPathComponent("Recordings")) {
                    let kept = recordings.appendingPathComponent(file.lastPathComponent)
                    if let have = size(kept), have == size(file) ?? have { continue }
                    guard let data = readData(file) else { continue }
                    try? data.write(to: kept, options: .atomic)
                }
            }
        }
    }

    private static func isDirectory(_ u: URL) -> Bool {
        (try? u.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true
    }

    /// The course folders: the linked folder itself when it is one course, else each folder inside it.
    private static func courseFolders(in root: URL) -> [URL] {
        let fm = FileManager.default
        let children = (try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles])) ?? []
        let dirs = children.filter(isDirectory)
        if dirs.contains(where: { parts.contains($0.lastPathComponent) }) { return [root] }
        return dirs.filter { !$0.lastPathComponent.hasPrefix("_") }
            .sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
    }

    private static func jsonFiles(in dir: URL) -> [URL] { files("json", in: dir) }

    private static func files(_ kind: String, in dir: URL) -> [URL] {
        let fm = FileManager.default
        guard let items = try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.isDirectoryKey], options: []) else { return [] }
        return items.compactMap { item -> URL? in
            // A file not downloaded yet shows as ".name.json.icloud": ask for it; the coordinated read brings it down
            let name = item.lastPathComponent
            if name.hasPrefix("."), name.hasSuffix(".icloud") {
                let real = dir.appendingPathComponent(String(name.dropFirst().dropLast(".icloud".count)))
                try? fm.startDownloadingUbiquitousItem(at: real)
                return real.pathExtension.lowercased() == kind ? real : nil
            }
            return item.pathExtension.lowercased() == kind ? item : nil
        }
        .sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
    }

    /// A coordinated read, which also brings down a cloud file that is not on the device yet.
    private static func readData(_ file: URL) -> Data? {
        var data: Data?
        var error: NSError?
        NSFileCoordinator().coordinate(readingItemAt: file, options: [], error: &error) { u in
            data = try? Data(contentsOf: u)
        }
        return data
    }

    private static func readCourse(_ dir: URL) -> CourseContents {
        var problems: [String] = []
        var bank: Bank?
        var packs: [Pack] = []
        var studies: [Study] = []

        func take(_ file: URL, asBank: Bool, asPack: Bool, asProgress: Bool) {
            guard let data = readData(file) else {
                problems.append("\(file.lastPathComponent): still downloading, it will load next time.")
                return
            }
            if asProgress, let s = readProgressFile(data) { studies.append(s); return }
            if asBank, bank == nil, let b = readQuestionFile(data) { bank = b; return }
            if asPack {
                switch readPackFile(data) {
                case .pack(let p): packs.append(p)
                case .problem(let p) where !asBank: problems.append("\(file.lastPathComponent): \(p)")
                default: break
                }
            }
        }

        let bankFiles = jsonFiles(in: dir.appendingPathComponent("Question banks"))
        for f in bankFiles { take(f, asBank: true, asPack: false, asProgress: false) }
        if !bankFiles.isEmpty && bank == nil { problems.append("\(dir.lastPathComponent): no Test Prep Studio question file could be read.") }
        for f in jsonFiles(in: dir.appendingPathComponent("Study packs")) { take(f, asBank: false, asPack: true, asProgress: false) }
        for f in jsonFiles(in: dir.appendingPathComponent("Progress")) { take(f, asBank: false, asPack: false, asProgress: true) }
        // A flat course folder: any kind of file at its top
        for f in jsonFiles(in: dir) { take(f, asBank: true, asPack: true, asProgress: true) }

        var pack: Pack?
        if !packs.isEmpty {
            let subject = packs[0].subject
            let same = packs.filter { $0.subject == subject }
            if same.count < packs.count { problems.append("\(dir.lastPathComponent): packs of another subject were left out. Give each subject its own course folder.") }
            var joined = joinPacks(same)
            var keys = Set<String>()
            joined.topics = joined.topics.filter { t in
                if keys.insert(t.key).inserted { return true }
                problems.append("\(t.topic) is in two pack files; the first one is used.")
                return false
            }
            pack = joined
        }
        // Each device's file may come from an older version without units: resolve them before merging
        let resolved = bank.map { b in studies.map { resolveUnits($0, b) } } ?? studies
        let study = resolved.isEmpty ? nil : resolved.dropFirst().reduce(resolved[0], mergeStudy)
        return CourseContents(name: dir.lastPathComponent, bank: bank, pack: pack, study: study, problems: problems, packFiles: packs.count)
    }

    // MARK: Writing

    /// Writes this device's progress for one course into its Progress folder, off the main thread.
    /// Other devices' files are never touched.
    func write(_ study: Study, course: String) {
        guard let root = url else { return }
        let data = progressFile(study, nowMillis())
        let name = deviceFile
        queue.async {
            let scoped = root.startAccessingSecurityScopedResource()
            defer { if scoped { root.stopAccessingSecurityScopedResource() } }
            let single = Self.courseFolders(in: root) == [root]
            let courseDir = single ? root : root.appendingPathComponent(course, isDirectory: true)
            guard FileManager.default.fileExists(atPath: courseDir.path) else { return }
            let dir = courseDir.appendingPathComponent("Progress", isDirectory: true)
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let file = dir.appendingPathComponent(name)
            var error: NSError?
            NSFileCoordinator().coordinate(writingItemAt: file, options: .forReplacing, error: &error) { u in
                try? data.write(to: u, options: .atomic)
            }
        }
    }
}
