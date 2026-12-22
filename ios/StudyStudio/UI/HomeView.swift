import SwiftUI
import UniformTypeIdentifiers

/// Which file the importer is open for.
enum FileTarget {
    case bank, pack, restore, folder
}

struct HomeView: View {
    @Environment(AppModel.self) private var model
    @State private var importing = false
    @State private var importTarget = FileTarget.bank
    @State private var showFiles = false
    @State private var showPlan = false
    @State private var showSettings = false
    @State private var exporting = false
    @State private var showGoal = false
    @Environment(\.dynamicTypeSize) private var type
    /// The stop shown on the right page, on two pages
    @State private var stop: MapNode?

    var body: some View {
        NavigationStack {
            BookReader { book in
                if book {
                    // Open foldable or wide screen: the map on the left page, everything else on the right
                    HStack(spacing: 0) {
                        ScrollViewReader { proxy in
                            ScrollView {
                                Group {
                                    if model.current?.ready == true {
                                        SagaMapView(proxy: proxy) { node in withAnimation(.snappy) { stop = node } }
                                            .id(model.currentID).transition(.opacity)
                                    } else {
                                        emptyMap
                                    }
                                }
                                .padding(.leading, 18).padding(.trailing, Book.gutter).padding(.bottom, 32)
                            }
                            .scrollIndicators(.hidden)
                        }
                        .modifier(LeftPage())
                        ScrollViewReader { proxy in
                            ScrollView {
                                VStack(spacing: 16) { side(book: true) }
                                    .padding(.leading, Book.gutter).padding(.trailing, 18).padding(.bottom, 32)
                            }
                            // What was just opened comes into view, wherever the page was
                            .onChange(of: stop?.id) { _, id in if id != nil { reveal("stop", proxy) } }
                            .onChange(of: showSettings) { _, now in if now { reveal("settings", proxy) } }
                        }
                        .scrollIndicators(.hidden)
                        .frame(maxWidth: .infinity)
                    }
                    .background(alignment: .top) { backdrop }
                } else {
                    Group {
                        if model.current?.ready == true && !type.isAccessibilitySize {
                            // One page: the top stays put and the map scrolls in its own window, opening at the stop reached
                            VStack(spacing: 12) {
                                VStack(spacing: 10) { compactTop }
                                    .padding(.horizontal, 18)
                                ScrollViewReader { proxy in
                                    ScrollView {
                                        SagaMapView(proxy: proxy, window: true).id(model.currentID).transition(.opacity)
                                    }
                                    .scrollIndicators(.hidden)
                                    .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
                                    .padding(.horizontal, 18).padding(.bottom, 12)
                                }
                            }
                            .frame(maxWidth: 600)
                            .frame(maxWidth: .infinity)
                            .background(alignment: .top) { backdrop }
                        } else {
                            ScrollViewReader { proxy in
                                ScrollView {
                                    VStack(spacing: 16) {
                                        side(book: false)
                                        if model.current?.ready == true {
                                            SagaMapView(proxy: proxy).id(model.currentID).transition(.opacity)
                                        }
                                    }
                                    .padding(.horizontal, 18)
                                    .padding(.bottom, 32)
                                    .frame(maxWidth: 600)
                                    .frame(maxWidth: .infinity)
                                }
                                .background(alignment: .top) { backdrop }
                                .scrollIndicators(.hidden)
                            }
                        }
                    }
                    .sheet(isPresented: $showGoal) {
                        ScrollView { GoalPanel(study: model.study, now: model.now).padding(20) }
                            .scrollBounceBehavior(.basedOnSize)
                            .presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
                    }
                    // On two pages the settings go on the right page, so they never sit across the fold
                    .sheet(isPresented: $showSettings) {
                        SettingsSheet().presentationDetents([.large]).presentationDragIndicator(.visible)
                    }
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { withAnimation(.snappy) { showSettings.toggle() } } label: { Image(systemName: "gearshape.fill") }
                        .accessibilityLabel("Settings")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { model.notice = nil; showFiles = true } label: {
                        Image(systemName: "folder.fill")
                    }
                    .accessibilityLabel("Your files")
                }
            }
            .toolbarBackground(.hidden, for: .navigationBar)
        }
        .sheet(isPresented: $showPlan) { PlanSheet() }
        .sheet(isPresented: $showFiles) {
            FilesSheet(onImport: open, exporting: $exporting)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: importTarget == .folder ? [.folder] : [.json]) { result in
            guard case .success(let url) = result else { return }
            if importTarget == .folder { model.linkFolder(url); return }
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url) else {
                model.notice = Notice(text: "That file could not be opened.", ok: false)
                return
            }
            switch importTarget {
            case .bank: model.openQuestionFile(data)
            case .pack: model.openPack(data)
            case .restore: model.restore(data)
            case .folder: break
            }
        }
        .fileExporter(isPresented: $exporting, document: JSONDocument(data: model.backup()), contentType: .json,
                      defaultFilename: "Study Studio progress \(Date.now.formatted(.iso8601.year().month().day())).json") { _ in }
        .fullScreenCover(item: Binding(get: { model.session }, set: { model.session = $0 })) { _ in
            PlayView()
        }
        .tint(Palette.accent)
    }

    /// Title, today's goal, notices and the steps to get a course ready.
    @ViewBuilder
    private func side(book: Bool) -> some View {
        header
        if book && showSettings {
            HStack {
                Text("Settings").font(.headline)
                Spacer()
                CloseButton(label: "Close settings") { withAnimation(.snappy) { showSettings = false } }
            }
            .id("settings")
            SettingsPanel()
        }
        GoalPanel(study: model.study, now: model.now)
        if let quick = model.quickStart {
            Button { model.playRound(quick) } label: {
                Row(spacing: 12) {
                    Guide(size: 50)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Start with just one minute").font(.body.weight(.bold)).foregroundStyle(Palette.text)
                        Text(quick.cards.isEmpty ? "One question on something you’ve met" : "Two cards and a question")
                            .font(.caption).foregroundStyle(Palette.muted)
                    }
                    Spacer(minLength: 0)
                    RowArrow()
                }
                .padding(.vertical, 8).padding(.leading, 10).padding(.trailing, 16)
                .background(Palette.violetSoft, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            }
            .buttonStyle(PressStyle())
        }
        if model.current?.ready == true {
            Button { showPlan = true } label: {
                Row(spacing: 12) {
                    Image(systemName: "list.number").font(.title3).foregroundStyle(Palette.accent).frame(minWidth: 30)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("My plan").font(.body.weight(.semibold)).foregroundStyle(Palette.text)
                        Text(planHint).font(.caption).foregroundStyle(Palette.muted).lines(2)
                    }
                    Spacer(minLength: 0)
                    RowArrow()
                }
                .cardStyle()
            }
            .buttonStyle(PressStyle())
        }
        if model.readFailed {
            NoteView(text: "Your saved progress could not be read. Nothing will be saved until you reopen the app.", ok: false)
        }
        if let notice = model.notice, !showFiles { NoteView(text: notice.text, ok: notice.ok) }
        if model.current?.ready != true {
            if model.folderName == nil {
                prompt(symbol: "folder.fill.badge.plus", title: "Link your study folder",
                       text: "Choose your Study Studio folder in iCloud Drive or your Obsidian vault. The app loads your packs and question bank from it every time, and saves your progress there.",
                       button: "Choose folder", secondary: ("Open a single file instead", { open(model.bank == nil ? .bank : .pack) })) { open(.folder) }
            } else if model.syncing {
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Loading from \(model.folderName ?? "your folder")…").font(.subheadline).foregroundStyle(Palette.muted)
                }
                .cardStyle()
            } else {
                prompt(symbol: "tray.fill", title: model.bank == nil ? "No question bank found" : "No study packs found",
                       text: model.bank == nil
                        ? "Put your Test Prep Studio question file (.json) in the \"Question banks\" folder of \(model.folderName ?? "your folder")."
                        : "Put your card packs (.json) in the \"Study packs\" folder of \(model.folderName ?? "your folder").",
                       button: "Check again", secondary: ("Choose another folder", { open(.folder) })) { model.refreshFolder(announce: true) }
            }
        } else if book, let course = model.current, let bank = course.bank {
            if let node = stop, model.nodes.contains(where: { $0.id == node.id }) {
                StopSheet(node: node, status: statusOf(model.nodes, model.study, model.now)[node.id] ?? NodeStatus()) { node in
                    stop = nil
                    model.play(node)
                }
                .overlay(alignment: .topTrailing) {
                    Button { withAnimation(.snappy) { stop = nil } } label: {
                        Image(systemName: "xmark.circle.fill").font(.title2).foregroundStyle(.tertiary)
                    }
                    .padding(14)
                    .accessibilityLabel("Close")
                }
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Palette.edge, lineWidth: 2).allowsHitTesting(false))
                .transition(.move(edge: .trailing).combined(with: .opacity))
                .id("stop")
            }
            CourseSummary(course: course, bank: bank)
        }
    }

    /// Above the map window on one page: the title, a slim line for today and two small buttons.
    @ViewBuilder
    private var compactTop: some View {
        header
        Button { showGoal = true } label: {
            let today = roundsToday(model.study, model.now)
            Row(spacing: 12) {
                Text("\(min(today, dailyGoal))/\(dailyGoal) today")
                    .font(.subheadline.weight(.bold)).foregroundStyle(Palette.text)
                Spacer(minLength: 0)
                HabitView(days: studyDays(model.study, model.now))
            }
            .padding(.vertical, 10).padding(.horizontal, 14)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.edge, lineWidth: 2).allowsHitTesting(false))
        }
        .buttonStyle(PressStyle())
        .accessibilityHint("Shows today's goal")
        HStack(spacing: 10) {
            if let quick = model.quickStart {
                chip("One minute", label: "Start with just one minute") { Guide(size: 28) } action: { model.playRound(quick) }
            }
            chip("My plan", label: "My plan. \(planHint)") {
                Image(systemName: "list.number").foregroundStyle(Palette.accent)
            } action: { showPlan = true }
        }
        if model.readFailed {
            NoteView(text: "Your saved progress could not be read. Nothing will be saved until you reopen the app.", ok: false)
        }
        if let notice = model.notice, !showFiles { NoteView(text: notice.text, ok: notice.ok) }
    }

    private func chip<Icon: View>(_ title: String, label: String, @ViewBuilder icon: () -> Icon, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                icon()
                Text(title).font(.subheadline.weight(.bold)).foregroundStyle(Palette.text).lines(1)
            }
            .padding(.vertical, 6).padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44)
            .background(Palette.violetSoft, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(label)
    }

    private func reveal(_ id: String, _ proxy: ScrollViewProxy) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { withAnimation(.snappy) { proxy.scrollTo(id, anchor: .top) } }
    }

    /// The plan's first step, in a line
    private var planHint: String {
        guard let c = model.current, let bank = c.bank, let pack = c.pack,
              let first = planFor(c.subject, pack, bank, model.study, model.now).first else {
            return "Your next lessons, with why"
        }
        return "Next: \(first.approach) · \(first.topic.topic)"
    }

    /// The left page before a course is ready.
    private var emptyMap: some View {
        VStack(spacing: 12) {
            Image(systemName: "map.fill").font(.system(size: 54)).foregroundStyle(Palette.edge)
            Text("Your map appears here").font(.headline).foregroundStyle(Palette.muted)
        }
        .frame(maxWidth: .infinity, minHeight: 420)
    }

    private func open(_ target: FileTarget) {
        importTarget = target
        importing = true
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Study Studio").font(.system(.largeTitle, design: .rounded, weight: .bold)).foregroundStyle(Palette.text)
            if model.courses.count > 1 {
                Menu {
                    ForEach(model.courses) { course in
                        Button {
                            withAnimation(.snappy) { model.select(course.id) }
                        } label: {
                            if course.id == model.currentID {
                                Label(course.title, systemImage: "checkmark")
                            } else {
                                Text(course.ready ? course.title : "\(course.title) (incomplete)")
                            }
                        }
                    }
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "books.vertical.fill")
                        Text(model.current?.title ?? "Choose a course").lines(1)
                        Image(systemName: "chevron.down").font(.caption.weight(.bold))
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Palette.blueInk)
                    .padding(.horizontal, 12).padding(.vertical, 7)
                    .background(Palette.blueSoft, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                }
                .accessibilityLabel("Course: \(model.current?.title ?? "none"). Change course")
            } else if let title = model.current?.title, model.current?.ready == true {
                Label(title, systemImage: "books.vertical.fill")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Palette.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var backdrop: some View {
        Palette.bg.ignoresSafeArea()
    }

    private func prompt(symbol: String, title: String, text: String, button: String,
                        secondary: (String, () -> Void)? = nil, action: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Image(systemName: symbol)
                .font(.title2)
                .foregroundStyle(Palette.blueInk)
                .frame(width: 48, height: 48)
                .background(Palette.blueSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(Palette.muted)
            }
            Button(button, action: action).buttonStyle(.main)
            if let secondary {
                Button(secondary.0, action: secondary.1)
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
            }
        }
        .cardStyle()
    }
}

/// Today's goal, study days and a ring of five arcs.
struct GoalPanel: View {
    let study: Study
    let now: Millis

    var body: some View {
        let today = roundsToday(study, now)
        NightPanel {
            VStack(alignment: .leading, spacing: 14) {
                Row(spacing: 16) {
                    GoalRing(done: today)
                    VStack(alignment: .leading, spacing: 6) {
                        Text(today >= dailyGoal ? "Goal reached" : today == 0 ? "Ready when you are" : "\(dailyGoal - today) to go")
                            .font(.system(.title2, design: .rounded, weight: .bold))
                        Text("Aim for \(dailyGoal) questions today. Reviews and fixes count too.")
                            .font(.footnote).foregroundStyle(.white.opacity(0.65))
                    }
                    Spacer(minLength: 0)
                }
                HabitView(days: studyDays(study, now), dark: true)
            }
        }
    }
}

/// Open a pack, back up and restore.
struct FilesSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let onImport: (FileTarget) -> Void
    @Binding var exporting: Bool

    var body: some View {
        ScrollView { files }.scrollBounceBehavior(.basedOnSize).background(Palette.bg)
    }

    private var files: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Your files").font(.title3.bold())
                Text("Your cards and your progress live on this device. Keep a copy somewhere safe.")
                    .font(.subheadline).foregroundStyle(Palette.muted)
            }
            if let notice = model.notice { NoteView(text: notice.text, ok: notice.ok) }
            folderSection
            VStack(spacing: 0) {
                tile("book.closed.fill", Palette.green, "Open a study pack", "Load the cards you study") { pick(.pack) }
                Divider().padding(.leading, 62)
                tile("square.and.arrow.down.fill", Palette.accent, "Back up my progress", "Save a copy to Files or Drive") {
                    dismiss(); exporting = true
                }
                Divider().padding(.leading, 62)
                tile("arrow.counterclockwise", Palette.orange, "Restore from a backup", "Bring back a saved copy") { pick(.restore) }
                Divider().padding(.leading, 62)
                tile("doc.text.fill", Palette.violet, model.bank == nil ? "Open your question file" : "Replace the question file",
                     model.bank.map { "\($0.name) · \($0.questions.count) questions" } ?? "Test Prep Studio's .json file") { pick(.bank) }
            }
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
        .padding(20)
    }

    @ViewBuilder
    private var folderSection: some View {
        VStack(spacing: 0) {
            if let name = model.folderName {
                Row(spacing: 14) {
                    Image(systemName: "icloud.fill")
                        .font(.system(size: 17, weight: .semibold)).foregroundStyle(.white)
                        .frame(width: 36, height: 36)
                        .background(Palette.main, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(name).font(.body.weight(.semibold)).foregroundStyle(Palette.text)
                        Text(model.syncing ? "Loading…" : "Linked. Loads every time you open the app").font(.footnote).foregroundStyle(Palette.muted)
                    }
                    Spacer()
                    Button { model.refreshFolder(announce: true) } label: {
                        Image(systemName: "arrow.clockwise").font(.body.weight(.semibold))
                    }
                    .disabled(model.syncing)
                    .accessibilityLabel("Load again")
                    Menu {
                        Button("Choose another folder") { pick(.folder) }
                        Button("Unlink", role: .destructive) { model.unlinkFolder() }
                    } label: {
                        Image(systemName: "ellipsis.circle").font(.body.weight(.semibold))
                    }
                }
                .padding(.horizontal, 14).padding(.vertical, 12)
            } else {
                tile("folder.fill.badge.plus", Color(hex: 0x0ea5e9), "Link a study folder", "iCloud Drive or your Obsidian vault") { pick(.folder) }
            }
        }
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    private func pick(_ target: FileTarget) {
        dismiss()
        // The importer opens once the sheet has gone
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { onImport(target) }
    }

    private func tile(_ symbol: String, _ color: Color, _ title: String, _ hint: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Row(spacing: 14) {
                Image(systemName: symbol)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 36, height: 36)
                    .background(color, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.body.weight(.semibold)).foregroundStyle(Palette.text)
                    Text(hint).font(.footnote).foregroundStyle(Palette.muted)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                RowArrow(font: .footnote)
            }
            .padding(.horizontal, 14).padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
    }
}

/// The progress backup, handed to the system's save dialog.
struct JSONDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data

    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}
