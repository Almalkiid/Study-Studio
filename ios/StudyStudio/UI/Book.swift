import SwiftUI

/// The open-book layout for wide screens: an unfolded foldable (where the fold runs down the middle), an iPad, or landscape.
/// Content goes on a left and a right page, and nothing is drawn across the middle, where the fold is.
enum Book {
    /// Space kept clear on each side of the middle, so no text or button sits on the fold
    static let gutter: CGFloat = 28

    /// Two pages when the whole screen is wide enough for each half to hold a comfortable column.
    static func isBook(screen: CGSize) -> Bool {
        screen.width >= 680 && screen.width > screen.height * 1.05
    }
}

private struct BookKey: EnvironmentKey { static let defaultValue = false }
private struct FoldKey: EnvironmentKey { static let defaultValue: CGFloat = 0 }
private struct SideKey: EnvironmentKey { static let defaultValue: CGFloat = 0 }

extension EnvironmentValues {
    /// True when the screen is shown as two pages
    var book: Bool {
        get { self[BookKey.self] }
        set { self[BookKey.self] = newValue }
    }

    /// Where the fold (the middle of the whole screen) is, measured from the leading edge of the app's safe area.
    /// The system can keep a strip on one side (as on an unfolded iPhone Duo), so this is not always half the app's width.
    var foldX: CGFloat {
        get { self[FoldKey.self] }
        set { self[FoldKey.self] = newValue }
    }

    /// Width of an empty strip the system keeps down the trailing side (as on the iPhone Duo), or 0
    var sideStrip: CGFloat {
        get { self[SideKey.self] }
        set { self[SideKey.self] = newValue }
    }
}

extension EnvironmentValues {
    /// Whether the main button goes in the side strip
    var usesSideStrip: Bool { sideStrip >= 44 }
}

/// The screen's main action, drawn as a round button in the side strip where there is one.
struct SideAction {
    var symbol: String
    var label: String
    var enabled = true
    var action: () -> Void
}

/// A round button that sits in the middle of the side strip, at the bottom.
struct SideButton: View {
    @Environment(\.sideStrip) private var side
    let action: SideAction

    var body: some View {
        Button(action: action.action) {
            Image(systemName: action.symbol)
                .font(.system(size: 20, weight: .bold))
                .foregroundStyle(Palette.mainInk)
                .frame(width: 52, height: 52)
                .background(Palette.main.opacity(action.enabled ? 1 : 0.3), in: Circle())
                .shadow(color: .black.opacity(action.enabled ? 0.2 : 0), radius: 8, y: 4)
        }
        .buttonStyle(PressStyle())
        .disabled(!action.enabled)
        .accessibilityLabel(action.label)
        .offset(x: side / 2 + 26 - 0.5, y: -10)
        .transition(.scale.combined(with: .opacity))
        .id(action.symbol)
    }
}

/// Measures the screen and hands its content whether to use two pages.
struct BookReader<Content: View>: View {
    @ViewBuilder var content: (Bool) -> Content

    var body: some View {
        GeometryReader { geo in
            let insets = geo.safeAreaInsets
            let screen = CGSize(width: geo.size.width + insets.leading + insets.trailing,
                                height: geo.size.height + insets.top + insets.bottom)
            let book = Book.isBook(screen: screen)
            content(book)
                .environment(\.book, book)
                .environment(\.foldX, screen.width / 2 - insets.leading)
                .environment(\.sideStrip, insets.trailing)
                .animation(.spring(duration: 0.45), value: book)
        }
    }
}

/// Two pages side by side when the screen is a book, one above the other otherwise.
/// The actions stay pinned at the bottom of the screen (under the right page on a book), as native apps keep them.
struct Pages<Left: View, Right: View, Actions: View>: View {
    @Environment(\.book) private var book
    @Environment(\.foldX) private var foldX
    var spacing: CGFloat = 14
    /// When this turns true, the page scrolls to the view marked .id(Pages.verdict), as after Check
    var reveal = false
    /// The main action, shown in the side strip where there is one (the actions bar is then left out)
    var side: SideAction? = nil
    /// On two pages, the friend sits in the empty part under a short left page
    var friend: Friend.Mood? = nil
    /// On two pages, a short left page sits in the middle, for results. A short right page always does.
    var centred = false
    @Environment(\.usesSideStrip) private var usesSide
    @State private var page: CGFloat = 0
    @State private var used: CGFloat = 0
    @ViewBuilder var left: Left
    @ViewBuilder var right: Right
    @ViewBuilder var actions: Actions

    var body: some View {
        pages
            .overlay(alignment: .bottomTrailing) {
                if usesSide, let side { SideButton(action: side) }
            }
            .animation(.spring(duration: 0.35), value: side?.symbol)
            .animation(.spring(duration: 0.35), value: side?.enabled)
    }

    private var showBar: Bool { !(usesSide && side != nil) }

    @ViewBuilder
    private var pages: some View {
        if book {
            HStack(alignment: .top, spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: spacing) { left }
                        .padding(.leading, 20).padding(.trailing, Book.gutter).padding(.vertical, 18)
                        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { used = $0 }
                }
                .scrollIndicators(.hidden)
                .modifier(ShortPage(centred: centred))
                .frame(width: foldX)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { page = $0 }
                .overlay(alignment: .bottom) {
                    let room = page - used
                    if let friend, room > 130 {
                        Guide(mood: friend, size: min(room - 20, 210)).padding(.bottom, 12)
                            .allowsHitTesting(false).transition(.opacity)
                    }
                }
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: spacing) { right }
                            .padding(.leading, Book.gutter).padding(.trailing, 20).padding(.vertical, 18)
                    }
                    .onChange(of: reveal) { _, now in scrollToVerdict(proxy, now) }
                }
                .scrollIndicators(.hidden)
                .modifier(ShortPage(centred: true))
                .safeAreaInset(edge: .bottom) {
                    if showBar { bar.padding(.leading, Book.gutter).padding(.trailing, 20) }
                }
                .frame(maxWidth: .infinity)
            }
        } else {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: spacing) {
                        left
                        right
                    }
                    .padding(18)
                    .frame(maxWidth: 600)
                    .frame(maxWidth: .infinity)
                }
                .onChange(of: reveal) { _, now in scrollToVerdict(proxy, now) }
            }
            .scrollIndicators(.hidden)
            .safeAreaInset(edge: .bottom) {
                if showBar { bar.padding(.horizontal, 18).frame(maxWidth: 600).frame(maxWidth: .infinity) }
            }
        }
    }

    static var verdict: String { "verdict" }

    private func scrollToVerdict(_ proxy: ScrollViewProxy, _ now: Bool) {
        guard now else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            withAnimation(.spring(duration: 0.5)) { proxy.scrollTo(Self.verdict, anchor: .top) }
        }
    }

    private var bar: some View {
        VStack(spacing: 10) { actions }
            .padding(.top, 12)
            .padding(.bottom, 8)
            .background(alignment: .top) {
                // Content scrolls under a soft fade rather than a hard edge
                LinearGradient(colors: [Palette.bg.opacity(0), Palette.bg], startPoint: .top, endPoint: .init(x: 0.5, y: 0.35))
                    .padding(.top, -24)
                    .ignoresSafeArea(edges: .bottom)
            }
    }
}

/// A page with little on it shows that in the middle. Before iOS 18 it stays at the top.
private struct ShortPage: ViewModifier {
    let centred: Bool

    func body(content: Content) -> some View {
        if #available(iOS 18, *) { content.defaultScrollAnchor(centred ? .center : .top, for: .alignment) } else { content }
    }
}

/// The right page of the home screen on a book: where the course stands.
struct CourseSummary: View {
    let course: Course
    let bank: Bank

    var body: some View {
        let nodes = course.pack.map { buildMap(bank, $0, includeCastle: course.subject == personalSubject) } ?? []
        let status = statusOf(nodes, course.study, nowMillis())
        let stages = nodes.filter { $0.kind == .stage }
        let passed = stages.filter { status[$0.id]?.passed == true }.count
        let stars = stages.reduce(0) { $0 + (status[$1.id]?.stars ?? 0) }
        // Scheduled reviews and topics being relearned after a miss
        let due = stages.filter { status[$0.id]?.due == true || status[$0.id]?.needsReview == true }.count
        let right = course.study.results.filter(\.right).count
        VStack(alignment: .leading, spacing: 14) {
            Text("Your course").font(.headline)
            Row(spacing: 10) {
                stat("\(passed)/\(stages.count)", "stages passed")
                stat("\(stars)", "stars")
                stat("\(due)", "to review")
            }
            ProgressView(value: Double(passed), total: Double(max(stages.count, 1)))
                .tint(Palette.green)
            Text(course.study.results.isEmpty
                 ? "Tap the glowing stop on the map to begin."
                 : "\(right) of \(course.study.results.count) check questions answered right.")
                .font(.subheadline).foregroundStyle(Palette.muted)
        }
        .cardStyle()
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.title3.bold()).foregroundStyle(Palette.text)
            Text(label).font(.caption).foregroundStyle(Palette.muted)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 10)
        .background(Palette.track, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

/// Sizes the left page so it ends exactly at the fold.
struct LeftPage: ViewModifier {
    @Environment(\.foldX) private var foldX

    func body(content: Content) -> some View {
        content.frame(width: foldX)
    }
}
