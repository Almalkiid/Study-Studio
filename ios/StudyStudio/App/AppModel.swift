import Foundation
import Observation
import WidgetKit

/// One answer of this run. Kept here because answers from another device can arrive in the record at any time.
struct Answer: Equatable {
    var right: Bool
    var sure: Bool
}

/// One step of play, shown full screen over the map.
enum Step: Equatable {
    case feed(Round)
    /// A lesson's one question, or a run of past mistakes: where it is, and the answers so far
    case check([Round], Int, [Answer])
    /// Missed questions once more, then the step after them
    indirect case again([Question], Step)
    case stepDone([Round], [Answer])
    case caseStudy(TopicPack)
    case exam(MapNode, [Question])
    case examDone(MapNode, ExamResult, [Miss])
    case done
}

/// A missed question and what was chosen, listed after a test that marks nothing on the way. Never saved.
struct Miss: Equatable {
    var question: Question
    var chosen: Int
}

struct Session: Identifiable, Equatable {
    let id = UUID()
    var step: Step
}

/// A line of feedback after opening or restoring a file.
struct Notice: Equatable {
    var text: String
    var ok: Bool
}

/// One course: its question bank, its cards and its own study record.
struct Course: Identifiable, Equatable {
    /// The course folder's name, or "local" for files opened one at a time
    var id: String
    var bank: Bank?
    var pack: Pack?
    var study: Study
    /// Came from the linked folder
    var linked: Bool

    /// One of the original Statistics and Physics courses that ship with the app
    var builtIn: Bool { BuiltIn.isBuiltIn(id) }
    /// Which course a progress backup belongs to: a built-in course's id, else personal study
    var subject: String { builtIn ? id : personalSubject }
    var title: String { pack?.subject ?? bank?.name ?? id }
    var ready: Bool { bank != nil && pack != nil }
}

@MainActor @Observable
final class AppModel {
    private(set) var courses: [Course] = []
    private(set) var currentID: String
    private(set) var readFailed = false
    var session: Session?
    var notice: Notice?
    /// The linked folder's name, nil when none is linked
    private(set) var folderName: String?
    private(set) var syncing = false

    private let base: URL
    private var stores: [String: Storage] = [:]
    private let folder: StudyFolder
    private static let currentKey = "currentCourse"
    private static let coursesKey = "linkedCourses"
    static let local = "local"

    init(folder: StudyFolder = StudyFolder()) {
        self.folder = folder
        base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("StudyStudio", isDirectory: true)
        currentID = UserDefaults.standard.string(forKey: Self.currentKey) ?? Self.local
        folderName = folder.name

        // Files opened one at a time live in the app's own folder, as before courses existed
        let localStore = Storage(folder: base)
        stores[Self.local] = localStore
        let loaded = localStore.load()
        readFailed = loaded.readFailed
        var list: [Course] = []
        // Courses from the linked folder, as last seen, so the app opens offline
        for id in UserDefaults.standard.stringArray(forKey: Self.coursesKey) ?? [] {
            let l = store(id).load()
            list.append(Course(id: id, bank: l.bank, pack: l.pack, study: l.study, linked: true))
        }
        if loaded.bank != nil || loaded.pack != nil || !loaded.study.results.isEmpty || list.isEmpty {
            list.insert(Course(id: Self.local, bank: loaded.bank, pack: loaded.pack, study: loaded.study, linked: false), at: 0)
        }
        // The original courses are always there, after your own
        for id in BuiltIn.ids {
            guard let built = BuiltIn.courses[id] else { continue }
            list.append(Course(id: id, bank: built.bank, pack: built.pack, study: store(id).load().study, linked: false))
        }
        // Older records have only topic names: give them their units from the bank
        for i in list.indices { if let b = list[i].bank { list[i].study = resolveUnits(list[i].study, b) } }
        courses = list
        if !courses.contains(where: { $0.id == currentID }) { currentID = courses.first?.id ?? Self.local }
        refreshFolder()
    }

    private func store(_ id: String) -> Storage {
        if let s = stores[id] { return s }
        let safe = id.replacingOccurrences(of: "/", with: "-")
        let s = Storage(folder: base.appendingPathComponent("courses", isDirectory: true).appendingPathComponent(safe, isDirectory: true))
        stores[id] = s
        return s
    }

    // MARK: The current course

    private var index: Int? { courses.firstIndex { $0.id == currentID } }
    var current: Course? { index.map { courses[$0] } }
    var bank: Bank? { current?.bank }
    var pack: Pack? { current?.pack }
    var study: Study { current?.study ?? .empty }
    /// Goes up when the app comes back or the day changes, so screens left open show the right day
    private var refreshed = 0
    var now: Millis { _ = refreshed; return nowMillis() }

    func wake() {
        refreshed += 1
        share()
        refreshFolder()
    }

    var nodes: [MapNode] {
        guard let bank, let pack else { return [] }
        return buildMap(bank, pack, includeCastle: current?.subject == personalSubject)
    }

    func select(_ id: String) {
        guard courses.contains(where: { $0.id == id }) else { return }
        currentID = id
        notice = nil
        UserDefaults.standard.set(id, forKey: Self.currentKey)
        share()
    }

    /// Changes the current course, creating the local one if files are opened one at a time with none there.
    private func update(_ id: String, _ change: (inout Course) -> Void) {
        if let i = courses.firstIndex(where: { $0.id == id }) {
            change(&courses[i])
        } else {
            var c = Course(id: id, bank: nil, pack: nil, study: .empty, linked: id != Self.local)
            change(&c)
            courses.append(c)
        }
    }

    private func keep(_ next: Study, course id: String? = nil) {
        let id = id ?? currentID
        let bank = courses.first { $0.id == id }?.bank
        let next = bank.map { resolveUnits(next, $0) } ?? next
        update(id) { $0.study = next }
        store(id).saveStudy(next)
        if courses.first(where: { $0.id == id })?.linked == true { folder.write(next, course: id) }
        share()
    }

    /// Tells the reminder and the widget where things stand: after every change, and each time the app opens.
    func share() {
        let now = nowMillis()
        Reminders.refresh(answeredToday: courses.contains { answeredToday($0.study, now) })
        var next = snapshot(study, now)
        next.friend = Friend.of(UserDefaults.standard.string(forKey: Friend.key)).rawValue
        guard next != Snapshot.read(), let data = try? JSONEncoder().encode(next) else { return }
        UserDefaults(suiteName: Snapshot.group)?.set(data, forKey: Snapshot.key)
        WidgetCenter.shared.reloadTimelines(ofKind: Snapshot.kind)
    }

    // MARK: Linked folder

    func linkFolder(_ url: URL) {
        do {
            try folder.link(url)
            folderName = folder.name
            refreshFolder(announce: true)
        } catch {
            notice = Notice(text: "That folder could not be linked. Try choosing it again.", ok: false)
        }
    }

    func unlinkFolder() {
        folder.unlink()
        folderName = nil
        notice = Notice(text: "Folder unlinked. Your courses and progress stay on this device.", ok: true)
    }

    /// Loads every course's bank, packs and every device's progress from the linked folder.
    func refreshFolder(announce: Bool = false) {
        guard folder.url != nil, !syncing else { return }
        syncing = true
        folder.load { [weak self] found in
            guard let self else { return }
            self.syncing = false
            guard let found else { return }
            var problems: [String] = []
            for c in found where c.bank != nil || c.pack != nil || c.study != nil {
                self.update(c.id) { course in
                    course.linked = true
                    if let b = c.bank, b != course.bank { course.bank = b; self.store(c.id).saveBank(b) }
                    if let p = c.pack, p != course.pack { course.pack = p; try? self.store(c.id).savePack(p) }
                }
                if let bank = self.courses.first(where: { $0.id == c.id })?.bank {
                    let mine = self.courses.first { $0.id == c.id }?.study ?? .empty
                    let resolved = resolveUnits(mine, bank)
                    if resolved != mine { self.keep(resolved, course: c.id) }
                }
                if let other = c.study {
                    let mine = self.courses.first { $0.id == c.id }?.study ?? .empty
                    // Older files have only topic names: resolve both sides first, as the web app does, so the same
                    // answer is never counted twice
                    let bank = self.courses.first { $0.id == c.id }?.bank
                    let merged = mergeStudy(bank.map { resolveUnits(mine, $0) } ?? mine, bank.map { resolveUnits(other, $0) } ?? other)
                    if merged != mine { self.keep(merged, course: c.id) }
                }
                problems += c.problems
            }
            let ids = found.filter { $0.bank != nil || $0.pack != nil }.map(\.id)
            UserDefaults.standard.set(ids, forKey: Self.coursesKey)
            // Leave out an empty local course once real ones are here
            if !ids.isEmpty, let local = self.courses.first(where: { $0.id == Self.local }),
               local.bank == nil, local.pack == nil, local.study.results.isEmpty {
                self.courses.removeAll { $0.id == Self.local }
            }
            if !self.courses.contains(where: { $0.id == self.currentID }) || self.current?.ready == false,
               let first = self.courses.first(where: \.ready) {
                self.select(first.id)
            }
            if let problem = problems.first {
                self.notice = Notice(text: problem, ok: false)
            } else if announce {
                let ready = found.filter { $0.bank != nil && $0.pack != nil }
                self.notice = ready.isEmpty
                    ? Notice(text: "Linked \(self.folderName ?? "the folder"), but no course has both a question bank and study packs yet.", ok: false)
                    : Notice(text: "Linked \(self.folderName ?? "the folder"): \(ready.count) \(ready.count == 1 ? "course" : "courses") (\(ready.map(\.name).joined(separator: ", "))).", ok: true)
            }
        }
    }

    // MARK: Play

    func play(_ node: MapNode) {
        guard let bank else { return }
        if node.kind == .stage, let topic = node.topic {
            playRound(stageRound(topic, bank, study, now))
        } else if node.kind != .stage {
            go(.exam(node, pickExam(bank, node, study)))
        }
    }

    /// Plays a topic's stage, from the study plan
    func play(unit: String, topic: String) {
        if let node = nodes.first(where: { $0.kind == .stage && $0.playable && $0.unit == unit && $0.topicName == topic }) {
            play(node)
        }
    }

    func playCurrent() {
        if let node = currentStop { play(node) } else { close() }
    }

    var currentStop: MapNode? {
        let nodes = self.nodes
        let status = statusOf(nodes, study, now)
        return nodes.first { status[$0.id]?.current == true }
    }

    /// Offered until the first answer of the day
    var quickStart: Round? {
        guard let bank, !answeredToday(study, now) else { return nil }
        let nodes = self.nodes
        return quickRound(nodes, statusOf(nodes, study, now), bank, study, now)
    }

    func playRound(_ round: Round) {
        if round.cards.isEmpty && round.question != nil { ask([round]) } else { go(.feed(round)) }
    }

    func ask(_ rounds: [Round]) { go(.check(rounds, 0, [])) }

    func go(_ step: Step) {
        if session == nil { session = Session(step: step) } else { session?.step = step }
    }

    func close() { session = nil }

    /// Records the round's check answer and returns the study record after it.
    @discardableResult
    func finish(_ round: Round, right: Bool, sure: Bool) -> Study {
        guard let q = round.question else { return study }
        let next = finishRound(study, round, CheckResult(eventId: newEventId(), topic: round.topic.topic, questionId: q.id,
                                                         right: right, sure: sure, at: now))
        keep(next)
        return next
    }

    /// The next question, then any missed ones again, then the finish. The day's goal has its own screen, once.
    func afterCheck(_ answer: Answer) {
        guard case .check(let rounds, let index, var answers)? = session?.step else { return }
        answers.append(answer)
        if index + 1 < rounds.count { return go(.check(rounds, index + 1, answers)) }
        let missed = zip(rounds, answers).compactMap { $1.right ? nil : $0.question }
        let today = roundsToday(study, now)
        let finish: Step = today >= dailyGoal && today - rounds.count < dailyGoal ? .done : .stepDone(rounds, answers)
        go(missed.isEmpty ? finish : .again(missed, finish))
    }

    func finishAgain() {
        if case .again(_, let next)? = session?.step { go(next) }
    }

    func recordExam(_ node: MapNode, _ result: ExamResult, _ questions: [Question], picks: [Int]) {
        // Once per sitting: a second tap can still arrive while the result comes in
        guard case .exam? = session?.step else { return }
        var result = result
        if result.eventId == nil { result.eventId = newEventId() }
        let units = Dictionary((bank?.questions ?? []).map { ($0.id, $0.unit) }, uniquingKeysWith: { a, _ in a })
        result.answers = result.answers.map { a in var a = a; if a.unit == nil { a.unit = units[a.id] }; return a }
        keep(finishExam(study, result))
        let missed = zip(questions, picks).compactMap { $1 == $0.answer ? nil : Miss(question: $0, chosen: $1) }
        let done = Step.examDone(node, result, missed)
        // A unit review ends once each missed question has been seen again. Longer sets and the two tests go straight to the result.
        go(missed.isEmpty || node.kind != .boss || unitTestKind(node.id) != nil ? done : .again(missed.map(\.question), done))
    }

    /// Keeps a teach-back self-rating or a case reflection. These never change grades or review dates.
    func record(_ signal: Signal) {
        var next = study
        next.signals = mergeSignals(study.signals, [signal])
        keep(next)
    }

    /// The topic's concept progress, from its current check questions
    func progress(_ topic: TopicPack, in study: Study? = nil) -> ConceptProgress {
        let ids = bank.map { b in b.questions.filter { $0.unit == topic.unit && $0.topic == topic.topic }.map(\.id) }
        return conceptProgress(study ?? self.study, topic, now, ids)
    }

    // MARK: Single files, for the current course

    func openQuestionFile(_ data: Data) {
        guard let b = readQuestionFile(data) else {
            notice = Notice(text: "That is not a Test Prep Studio question file.", ok: false)
            return
        }
        let id = current?.linked == true || current?.builtIn == true ? Self.local : currentID
        update(id) { $0.bank = b }
        store(id).saveBank(b)
        if let mine = courses.first(where: { $0.id == id })?.study { keep(mine, course: id) }
        select(id)
        notice = Notice(text: "Opened \(b.name): \(b.questions.count) questions.", ok: true)
    }

    func openPack(_ data: Data) {
        switch readPackFile(data) {
        case .problem(let problem):
            notice = Notice(text: problem, ok: false)
        case .pack(let p):
            let id = current?.linked == true || current?.builtIn == true ? Self.local : currentID
            let opened = "Opened \(p.subject): \(p.topics.count) topics."
            update(id) { $0.pack = p }
            select(id)
            do {
                try store(id).savePack(p)
                notice = Notice(text: opened, ok: true)
            } catch {
                notice = Notice(text: "\(opened) This device could not keep it, so open it again next time.", ok: false)
            }
        }
    }

    func restore(_ data: Data) {
        guard let backup = readProgressFile(data, subject: current?.subject ?? personalSubject) else {
            notice = Notice(text: isAnyBackup(data)
                ? "That backup belongs to another course. Switch to it first."
                : "That is not a Study Studio backup.", ok: false)
            return
        }
        let merged = mergeStudy(study, bank.map { resolveUnits(backup, $0) } ?? backup)
        let added = merged.results.count - study.results.count
        keep(merged)
        notice = Notice(text: "Restored into \(current?.title ?? "this course"): \(added) \(added == 1 ? "answer" : "answers") added.", ok: true)
    }

    func backup() -> Data { progressFile(study, now, subject: current?.subject ?? personalSubject) }

    /// A Study Studio backup of any course
    private func isAnyBackup(_ data: Data) -> Bool {
        (try? JSONDecoder().decode(JSONValue.self, from: data))?["format"]?.string == "study-studio-progress"
    }
}
