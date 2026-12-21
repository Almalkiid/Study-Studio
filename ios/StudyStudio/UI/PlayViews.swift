import SwiftUI
import UIKit

/// What an answer feels like, and sounds like when sounds are on.
@MainActor
enum Haptics {
    static func right() { done(); Sounds.play(.right) }
    static func wrong() { UINotificationFeedbackGenerator().notificationOccurred(.error); Sounds.play(.wrong) }
    static func cheer() { done(); Sounds.play(.cheer) }
    static func done() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func tap() { UISelectionFeedbackGenerator().selectionChanged() }
}

/// Whichever step of play is on screen, over the map.
struct PlayView: View {
    @Environment(AppModel.self) private var model
    /// A new step has just come in, and does not take taps meant for the one before
    @State private var turning = true

    var body: some View {
        BookReader { book in
            ZStack {
                Palette.bg.ignoresSafeArea()
                switch model.session?.step {
                case .feed(let round)?:
                    FeedView(round: round, source: model.pack?.source ?? "Book")
                        .transition(.opacity)
                case .check(let rounds, let index, _)?:
                    CheckView(round: rounds[index], index: index, count: rounds.count)
                        .id(index)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                case .again(let questions, _)?:
                    AgainView(questions: questions)
                        .transition(.opacity)
                case .stepDone(let rounds, let answers)?:
                    StepDoneView(rounds: rounds, answers: answers)
                        .transition(.scale(scale: 0.95).combined(with: .opacity))
                case .caseStudy(let topic)?:
                    if let item = scenarioFor(model.current?.subject ?? personalSubject, topic) { CaseSheet(item: item, topic: topic, twoPages: book) }
                case .exam(let node, let questions)?:
                    ExamView(node: node, questions: questions)
                        .transition(.opacity)
                case .examDone(let node, let result, let misses)?:
                    ExamDoneView(node: node, result: result, misses: misses)
                        .transition(.scale(scale: 0.95).combined(with: .opacity))
                case .done?:
                    DoneView().transition(.scale(scale: 0.95).combined(with: .opacity))
                case nil:
                    EmptyView()
                }
            }
        }
        .animation(.spring(duration: 0.45), value: model.session?.step)
        .allowsHitTesting(!turning)
        .task(id: model.session?.step) {
            turning = true
            try? await Task.sleep(for: .milliseconds(400))
            if !Task.isCancelled { turning = false }
        }
    }
}

// MARK: Feed

/// Full-screen cards, one under the next, with a bar per card like stories. The next card appears once this one is answered.
struct FeedView: View {
    @Environment(AppModel.self) private var model
    let round: Round
    let source: String
    @State private var picks: [Int] = []
    /// A missed card joins the end of the line, until it is right
    @State private var cards: [Card]
    /// The place in the line, as a missed card is there more than once
    @State private var page: Int?
    /// The close button's row grows with the text size, and the cards start under it
    @State private var topHeight: CGFloat = 78
    @AppStorage(Speaker.key) private var readAloud = false
    @State private var gate = TapGate()

    init(round: Round, source: String) {
        self.round = round
        self.source = source
        _cards = State(initialValue: round.cards)
    }

    var body: some View {
        GeometryReader { geo in
            // The iPhone Duo keeps an empty strip down the side; the next button goes there, so the card gets the full height
            let side = geo.safeAreaInsets.trailing
            let useSide = side >= 44
            feed(footers: !useSide)
                .overlay(alignment: .bottomTrailing) {
                    if useSide, let button = sideButton {
                        button
                            .offset(x: side / 2 + 26 - 0.5, y: -10)
                            .transition(.scale.combined(with: .opacity))
                    }
                }
                .animation(.spring(duration: 0.35), value: picks.count)
                .animation(.spring(duration: 0.35), value: page)
        }
    }

    private func feed(footers: Bool) -> some View {
        let shown = Array(cards.prefix(picks.count + 1))
        return ScrollView(.vertical) {
            LazyVStack(spacing: 0) {
                ForEach(Array(shown.enumerated()), id: \.offset) { i, card in
                    FeedCard(card: card, again: i >= round.cards.count, source: source, topic: round.topic, pick: i < picks.count ? picks[i] : nil,
                             footer: footers ? AnyView(footer(i)) : AnyView(EmptyView())) { choice in
                        pick(i, choice)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, topHeight - 2)
                    .padding(.bottom, 8)
                    .containerRelativeFrame(.vertical)
                    .id(i)
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging)
        .scrollPosition(id: $page)
        .scrollIndicators(.hidden)
        .overlay(alignment: .top) { top.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { topHeight = $0 } }
        .onChange(of: visible, initial: true) { _, i in
            Speaker.shared.stop()
            if readAloud && i == picks.count { Speaker.shared.read(spokenCard(cards[i])) }
        }
    }

    /// The card on screen, by its place in the round
    private var visible: Int { page ?? 0 }

    /// The round button in the side strip: next card once this one is answered, then on to the question
    private var sideButton: AnyView? {
        let i = visible
        guard i < picks.count else { return nil }
        let last = i + 1 >= cards.count
        return AnyView(
            Button {
                guard gate.pass() else { return }
                if last { model.ask([round]) } else { goTo(i + 1) }
            } label: {
                Image(systemName: last ? "arrow.right" : "chevron.down")
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(Palette.mainInk)
                    .frame(width: 52, height: 52)
                    .background(Palette.main, in: Circle())
                    .background(Palette.mainEdge, in: Circle().offset(y: 4))
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel(last ? "Question time" : "Next card")
            .id(last)
        )
    }

    private var top: some View {
        VStack(spacing: 12) {
            Segments(count: cards.count, done: picks.count)
            HStack {
                CloseButton { model.close() }
                Spacer()
                ModePill(text: round.mode.label)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 6)
        .padding(.bottom, 10)
        .background(LinearGradient(colors: [Palette.bg, Palette.bg.opacity(0.9), Palette.bg.opacity(0)], startPoint: .top, endPoint: .bottom))
    }

    @ViewBuilder
    private func footer(_ i: Int) -> some View {
        if i < picks.count {
            if i + 1 < cards.count {
                Button { if gate.pass() { goTo(i + 1) } } label: {
                    Label("Next card", systemImage: "chevron.down")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .transition(.opacity)
            } else {
                Button { if gate.pass() { model.ask([round]) } } label: {
                    Label("Question time", systemImage: "arrow.right")
                }
                .buttonStyle(.main)
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        // Nothing is held back before the answer, so the card reaches down to the bottom of the screen
    }

    private func pick(_ i: Int, _ choice: Int) {
        guard i == picks.count, gate.pass() else { return }
        Speaker.shared.stop()
        let card = cards[i]
        if card.kind == .explain { Haptics.tap() } else if choice == card.answer { Haptics.right() } else { Haptics.wrong() }
        withAnimation(.spring(duration: 0.35)) {
            picks.append(choice)
            if card.kind != .explain && choice != card.answer { cards.append(card) }
        }
        if i + 1 < cards.count {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) {
                // Only move on by itself if the person has not already scrolled or started the explanation
                if visible == i && Speaker.shared.text == nil { goTo(i + 1) }
            }
        }
    }

    private func goTo(_ i: Int) {
        withAnimation(.spring(duration: 0.5)) { page = i }
    }
}

/// One card. On two pages, the question sits on the left page and the choices on the right, so nothing crosses the fold.
struct FeedCard: View {
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.book) private var twoPages
    @Environment(\.foldX) private var foldX
    let card: Card
    var again = false
    let source: String
    let topic: TopicPack
    let pick: Int?
    let footer: AnyView
    let onPick: (Int) -> Void
    @State private var showSource = false

    private var style: KindStyle { KindStyle.of(card.kind) }
    private var graded: Bool { card.kind != .explain }
    private var drawing: String? { cardImage(card) }

    var body: some View {
        GeometryReader { geo in
            // The card is the page less the button under it; a drawing takes half of the card
            layout(drawingHeight: max((geo.size.height - 56) * 0.5, 160))
        }
    }

    @ViewBuilder
    private func layout(drawingHeight: CGFloat) -> some View {
        if twoPages {
            HStack(alignment: .top, spacing: Book.gutter * 2) {
                FitOrScroll {
                    VStack(alignment: .leading, spacing: 14) {
                        header
                        question
                    }
                    .padding(24)
                }
                .frame(maxHeight: .infinity, alignment: .topLeading)
                // The feed page is inset by 16 points, and half the gap sits on each side of the fold
                .frame(width: max(foldX - 16 - Book.gutter, 200))
                .modifier(CardFace())
                VStack(spacing: 12) {
                    FitOrScroll(center: true, reveal: pick) {
                        VStack(alignment: .leading, spacing: 14) {
                            if let drawing {
                                CardDrawing(svg: drawing, height: drawingHeight - 24)
                                    .accessibilityLabel(card.isBlank ? "Drawing with one word missing" : "Drawing")
                            }
                            choices
                            if let pick { reveal(right: pick == card.answer) }
                        }
                        .padding(24)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                    .modifier(CardFace())
                    footer
                }
                .frame(maxWidth: .infinity)
            }
        } else {
            VStack(spacing: 12) {
                FitOrScroll(reveal: pick) {
                    VStack(alignment: .leading, spacing: 14) {
                        header
                        question
                        Spacer(minLength: 8)
                        if let drawing {
                            CardDrawing(svg: drawing, height: drawingHeight - 22)
                                .accessibilityLabel(card.isBlank ? "Drawing with one word missing" : "Drawing")
                        }
                        choices
                        if let pick { reveal(right: pick == card.answer) }
                    }
                    .padding(22)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .modifier(CardFace())
                footer
            }
            .frame(maxWidth: 600)
            .frame(maxWidth: .infinity)
        }
    }

    private var header: some View {
        Row(spacing: 8) {
            Label {
                Text(again ? "One more look" : card.isBlank ? "Fill the blank" : style.label).font(.subheadline.weight(.bold))
            } icon: {
                Image(systemName: again ? "arrow.triangle.2.circlepath" : card.isBlank ? "photo.fill" : style.symbol)
                    .font(.system(size: 15, weight: .semibold))
                    .frame(width: 34, height: 34)
                    .background(style.soft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            }
            .foregroundStyle(style.ink)
            Spacer(minLength: 0)
            if let page = card.page {
                Button { withAnimation(.snappy) { showSource.toggle() } } label: {
                    Text(showSource ? "\(source) · \(unitShort) · page \(page)" : "p. \(page)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Palette.muted)
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(Palette.track, in: Capsule())
                }
                .accessibilityLabel("Source: page \(page)")
            }
            SpeakButton(text: spokenCard(card), label: "Read this card aloud")
        }
    }

    @ViewBuilder
    private var question: some View {
        Text(topic.topic).topicLine()
        Text(card.prompt)
            // A card with a drawing gives the drawing the room
            .heading(twoPages ? 30 : (drawing == nil ? 27 : 21))
            .kerning(-0.5)
            .foregroundStyle(Palette.text)
            .minimumScaleFactor(0.85)
            .fixedSize(horizontal: false, vertical: true)

    }

    private var unitShort: String {
        topic.unit.replacingOccurrences(of: #"^Study Unit (\d+):.*$"#, with: "Unit $1", options: .regularExpression)
    }

    @ViewBuilder
    private var choices: some View {
        let buttons = ForEach(Array(card.choices.enumerated()), id: \.offset) { i, text in
            ChoiceButton(text: text, mark: mark(i), chosen: pick == i) { onPick(i) }
                .disabled(pick != nil)
        }
        if card.choices.count == 2 && !twoPages && !type.isAccessibilitySize {
            HStack(spacing: 10) { buttons }
        } else {
            VStack(spacing: 10) { buttons }
        }
    }

    private func mark(_ i: Int) -> ChoiceButton.Mark {
        guard let pick, graded else { return .none }
        return i == card.answer ? .right : i == pick ? .wrong : .dim
    }

    private func reveal(right: Bool) -> some View {
        Row(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 6) {
                if graded {
                    Label(right ? "Correct" : "Not quite yet", systemImage: right ? "checkmark.circle.fill" : "arrow.triangle.2.circlepath")
                        .font(.subheadline.weight(.bold))
                }
                Text(card.why).font(.body).fixedSize(horizontal: false, vertical: true)
                if graded && !right { Text("You’ll see this again before you finish.").font(.footnote.weight(.semibold)) }
            }
            Spacer(minLength: 0)
            SpeakButton(text: spoken(card.why), label: "Read the explanation aloud")
        }
        .foregroundStyle(!graded ? Palette.text : right ? Palette.greenInk : Palette.retryInk)
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(!graded ? Palette.track : right ? Palette.greenSoft : Palette.retrySoft,
                    in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }
}

/// Content shown as it is when it fits, and in its own scroll view when it does not, so nothing shrinks or gets cut.
struct FitOrScroll<Content: View>: View {
    var center = false
    /// When this changes, a scrolling card shows its end, where the answer's explanation appears
    var reveal: Int? = nil
    @ViewBuilder var content: Content

    var body: some View {
        ViewThatFits(in: .vertical) {
            VStack(spacing: 0) {
                if center { Spacer(minLength: 0) }
                content
                Spacer(minLength: 0)
            }
            ScrollViewReader { proxy in
                ScrollView {
                    content
                    Color.clear.frame(height: 1).id("end")
                }
                .scrollIndicators(.hidden)
                .scrollBounceBehavior(.basedOnSize)
                .onChange(of: reveal) { _, _ in
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                        withAnimation(.spring(duration: 0.5)) { proxy.scrollTo("end", anchor: .bottom) }
                    }
                }
            }
        }
    }
}

/// The rounded face of a feed card.
struct CardFace: ViewModifier {
    func body(content: Content) -> some View {
        content
            .background(Palette.card)
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(Palette.edge, lineWidth: 2))
    }
}

struct ChoiceButton: View {
    enum Mark { case none, right, wrong, dim }
    let text: String
    let mark: Mark
    let chosen: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack {
                Text(text).font(.body.weight(.semibold)).multilineTextAlignment(.leading)
                    .lineLimit(nil).fixedSize(horizontal: false, vertical: true)
                    .layoutPriority(1)
                Spacer(minLength: 4)
                if mark == .right { Image(systemName: "checkmark").font(.body.weight(.bold)) }
                if mark == .wrong { Image(systemName: "xmark").font(.body.weight(.bold)) }
            }
            .foregroundStyle(ink)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .frame(maxWidth: .infinity, minHeight: 58, alignment: .leading)
            .background(fill, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(border, lineWidth: 2))
            .background(border, in: RoundedRectangle(cornerRadius: 18, style: .continuous).offset(y: 3))
            .opacity(mark == .dim ? 0.5 : 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .scaleEffect(mark == .right ? 1.02 : 1)
        .animation(.spring(duration: 0.35, bounce: 0.5), value: mark == .right)
    }

    private var ink: Color { mark == .right ? Palette.greenInk : mark == .wrong ? Palette.retryInk : Palette.text }
    private var fill: Color { mark == .right ? Palette.greenSoft : mark == .wrong ? Palette.retrySoft : chosen ? Palette.track : Palette.card }
    private var border: Color { mark == .right ? Palette.green : mark == .wrong ? Palette.retry : chosen ? Palette.main : Palette.edge }
}

// MARK: Exam questions

/// An exam question's text, as a card.
struct QuestionText: View {
    @Environment(\.book) private var twoPages
    let question: Question
    @AccessibilityFocusState private var focused: Bool

    var body: some View {
        Row(alignment: .top, spacing: 8) {
            Text(question.text)
                .accessibilityFocused($focused)
                .font(twoPages ? .title2.weight(.bold) : .title3.weight(.bold))
                .foregroundStyle(Palette.text)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            SpeakButton(text: spokenQuestion(question), label: "Read the question aloud")
        }
        .cardStyle()
        // VoiceOver moves to each new question, once it has slid in
        .task {
            try? await Task.sleep(for: .seconds(0.6))
            focused = true
        }
    }
}

/// Why the answer is right, under the question on two pages and after the verdict on one.
struct ExplanationCard: View {
    let text: String

    var body: some View {
        Row(alignment: .top, spacing: 8) {
            Text(text).font(.body).foregroundStyle(Palette.text).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            SpeakButton(text: spoken(text), label: "Read the explanation aloud")
        }
        .cardStyle()
    }
}

/// An exam question's lettered options.
struct QuestionOptions: View {
    let question: Question
    let chosen: Int?
    let checked: Bool
    let onChoose: (Int) -> Void
    @ScaledMetric(relativeTo: .subheadline) private var badge: CGFloat = 28

    var body: some View {
        VStack(spacing: 10) {
            ForEach(Array(question.options.enumerated()), id: \.offset) { i, text in
                let mark: ChoiceButton.Mark = !checked ? .none : i == question.answer ? .right : i == chosen ? .wrong : .none
                Button { Haptics.tap(); Speaker.shared.stop(); onChoose(i) } label: {
                    Row(alignment: .top, spacing: 12) {
                        Text(letter(i))
                            .font(.subheadline.weight(.heavy))
                            .frame(width: badge, height: badge)
                            .background(chosen == i && !checked ? Palette.main : Palette.track, in: Circle())
                            .foregroundStyle(chosen == i && !checked ? Palette.mainInk : Palette.muted)
                        Text(text).font(.body).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                        if mark != .none {
                            Image(systemName: mark == .right ? "checkmark" : "xmark").font(.body.weight(.bold))
                                .accessibilityLabel(mark == .right ? "Best answer" : "Your answer")
                        }
                    }
                    .foregroundStyle(mark == .right ? Palette.greenInk : mark == .wrong ? Palette.retryInk : Palette.text)
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(mark == .right ? Palette.greenSoft : mark == .wrong ? Palette.retrySoft : Palette.card,
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .strokeBorder(mark == .right ? Palette.green : mark == .wrong ? Palette.retry : chosen == i ? Palette.main : Palette.edge, lineWidth: 2))
                    .background(mark == .right ? Palette.green : mark == .wrong ? Palette.retry : chosen == i ? Palette.main : Palette.edge,
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous).offset(y: 3))
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressStyle())
                .disabled(checked)
            }
        }
    }
}

/// What happened, in kind words. After a miss, both answers.
struct VerdictView: View {
    let question: Question
    let chosen: Int
    let text: String
    var after = ""

    var body: some View {
        let right = chosen == question.answer
        Row(alignment: right ? .center : .top, spacing: 14) {
            Guide(mood: right ? .happy : .think, size: 58)
            VStack(alignment: .leading, spacing: 8) {
                Text(text).font(.system(.title3, design: .rounded, weight: .bold))
                if !right {
                    BothAnswers(question: question, chosen: chosen)
                }
                if !after.isEmpty { Text(after).font(.footnote.weight(.semibold)) }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .foregroundStyle(right ? Palette.greenInk : Palette.retryInk)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(right ? Palette.greenSoft : Palette.retrySoft, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// After a miss: your answer with a cross, and the best one with a tick.
struct BothAnswers: View {
    let question: Question
    let chosen: Int

    var body: some View {
        line("Your answer", "xmark", chosen)
        line("Best answer", "checkmark", question.answer)
    }

    private func line(_ label: String, _ symbol: String, _ i: Int) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Label(label, systemImage: symbol).font(.caption.weight(.semibold))
            Text("\(letter(i)). \(question.options[i])").font(.subheadline)
        }
    }
}

/// The one exam question that decides the next round.
struct CheckView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.book) private var twoPages
    @Environment(\.usesSideStrip) private var usesSide
    let round: Round
    /// Its place in a run of past mistakes; a lesson has one question
    var index = 0
    var count = 1
    @State private var chosen: Int?
    @State private var sure = true
    @State private var after: Study?
    @State private var teaching = false
    @State private var investigating = false
    @State private var planning = false
    @State private var gate = TapGate()

    var body: some View {
        if let q = round.question {
            content(q)
                .sheet(isPresented: $teaching) {
                    TeachBackSheet(question: q, right: chosen == q.answer, sure: sure, study: after ?? model.study)
                }
                .sheet(isPresented: $investigating) {
                    if let item = scenario { CaseSheet(item: item, topic: round.topic) }
                }
                .sheet(isPresented: $planning) { PlanSheet() }
        } else {
            VStack(spacing: 16) {
                Text("This topic has no question in your bank yet.").foregroundStyle(Palette.muted)
                Button("Back to the map") { model.close() }.buttonStyle(.main)
            }
            .padding(24)
        }
    }

    private func content(_ q: Question) -> some View {
        let right = chosen == q.answer
        let check = {
            guard gate.pass(), after == nil else { return }
            Speaker.shared.stop()
            if right && sure { Haptics.right() } else if !right { Haptics.wrong() } else { Haptics.tap(); Sounds.play(.right) }
            withAnimation(.spring(duration: 0.4)) { after = model.finish(round, right: right, sure: sure) }
        }
        let onward = index + 1 == count ? "Continue" : "Next question"
        let next = { if gate.pass() { model.afterCheck(Answer(right: right, sure: sure)) } }
        let side = after == nil
            ? SideAction(symbol: "checkmark", label: "Check", enabled: chosen != nil, action: check)
            : SideAction(symbol: "arrow.right", label: onward, action: next)
        return Pages(reveal: after != nil, side: side, friend: after == nil ? .smile : nil) {
            HStack {
                ModePill(text: count > 1 ? "Fix past mistakes · \(index + 1) of \(count)" : "One question")
                Spacer()
                CloseButton(label: after == nil ? "Close" : "Back to the map") { model.close() }
            }
            Text(round.topic.topic).topicLine()
            QuestionText(question: q)
            // On two pages the explanation sits under the question; on one, after the verdict
            if after != nil && twoPages { ExplanationCard(text: q.explanation) }
        } right: {
            QuestionOptions(question: q, chosen: chosen, checked: after != nil) { chosen = $0 }
            if after == nil && usesSide { surePicker }
            if after != nil {
                VerdictView(question: q, chosen: chosen ?? 0,
                            text: right ? (sure ? "Right!" : "Right, and it’s fine to be unsure.") : "Not quite yet",
                            after: right ? "" : "You’ll see this again before you finish.")
                    .id("verdict")
                if !twoPages { ExplanationCard(text: q.explanation) }
                // A past mistake or a one-minute question on its own is not a stage
                if !round.cards.isEmpty {
                    Text(whatNext(right)).font(.subheadline).foregroundStyle(Palette.muted).frame(maxWidth: .infinity)
                        .multilineTextAlignment(.center)
                }
                if let after {
                    ConceptCard(progress: model.progress(round.topic, in: after), now: model.now)
                }
                if (!right || !sure) && scenario != nil {
                    CoachButton(symbol: "magnifyingglass", title: "Investigate your answer",
                                hint: "Two quick decisions on a related case, then a reflection") { investigating = true }
                }
                CoachButton(symbol: "text.bubble.fill", title: "Teach it back",
                            hint: "Explain it in your own words and compare with the source") { teaching = true }
                CoachButton(symbol: "list.number", title: "View my plan",
                            hint: "Your next lessons and why") { planning = true }
            }
        } actions: {
            if after == nil {
                surePicker
                Button("Check", action: check)
                    .buttonStyle(.main)
                    .disabled(chosen == nil)
            } else {
                Button(onward, action: next).buttonStyle(.main)
            }
        }
    }

    private var surePicker: some View {
        Picker("How sure are you?", selection: $sure) {
            Text("Sure").tag(true)
            Text("Unsure").tag(false)
        }
        .pickerStyle(.segmented)
        .controlSize(.large)
    }

    private var scenario: Scenario? { scenarioFor(model.current?.subject ?? personalSubject, round.topic) }

    private func whatNext(_ right: Bool) -> String {
        if right && sure { return "Stage passed. The next stop on the map is open, and this one comes back when a review is due." }
        if let after, topicState(after, round.topic, model.now) == .weak {
            return "This one needs a little more time. Each visit brings a new angle and a different question."
        }
        return "Play this stage again when you like, for another angle and a different question."
    }
}

/// A boss, tower or castle: mixed exam questions one at a time, each marked straight away with its explanation.
/// The skip and gold tests mark nothing until the end.
struct ExamView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.book) private var twoPages
    let node: MapNode
    let questions: [Question]
    @State private var index = 0
    @State private var chosen: Int?
    @State private var checked = false
    @State private var answers: [ExamAnswer] = []
    @State private var picks: [Int] = []
    @State private var started = Date.now
    @State private var leaving = false
    @State private var gate = TapGate()

    var body: some View {
        if questions.isEmpty {
            VStack(spacing: 16) {
                Text("There are no questions for this yet.").foregroundStyle(Palette.muted)
                Button("Back to the map") { model.close() }.buttonStyle(.main)
            }
            .padding(24)
        } else {
            exam(questions[index])
        }
    }

    private func exam(_ q: Question) -> some View {
        let right = chosen == q.answer
        let last = index == questions.count - 1
        let test = unitTestKind(node.id) != nil
        let keep = {
            answers.append(ExamAnswer(id: q.id, topic: q.topic, unit: q.unit, right: right))
            picks.append(chosen ?? 0)
        }
        let check = {
            guard gate.pass(), !checked else { return }
            Speaker.shared.stop()
            if right { Haptics.right() } else { Haptics.wrong() }
            withAnimation(.spring(duration: 0.4)) {
                checked = true
                keep()
            }
        }
        let next = {
            guard gate.pass(), chosen != nil else { return }
            Speaker.shared.stop()
            if test { keep() }
            if last {
                model.recordExam(node, ExamResult(id: node.id, at: model.now, answers: answers), questions, picks: picks)
            } else {
                withAnimation(.spring(duration: 0.4)) {
                    index += 1
                    chosen = nil
                    checked = false
                }
            }
        }
        let onward = last ? "See the result" : "Next question"
        let side = !checked && !test
            ? SideAction(symbol: "checkmark", label: "Check", enabled: chosen != nil, action: check)
            : SideAction(symbol: last ? "flag.checkered" : "arrow.right", label: onward, enabled: chosen != nil, action: next)
        let name = ModePill(text: "\(node.examName) · \(index + 1) of \(questions.count)")
        return Pages(reveal: checked, side: side, friend: checked ? nil : .smile) {
            HStack {
                CloseButton(label: "Leave") { if answers.isEmpty { model.close() } else { leaving = true } }
                Spacer()
                if !type.isAccessibilitySize {
                    name
                    Spacer()
                }
                if node.kind == .castle {
                    TimelineView(.periodic(from: .now, by: 30)) { ctx in
                        Text("\(Int(ctx.date.timeIntervalSince(started) / 60)) of 120 min")
                    }
                    .font(.footnote).foregroundStyle(Palette.muted)
                } else {
                    Text(test ? "4 to pass" : "\(answers.filter(\.right).count) right").font(.footnote).foregroundStyle(Palette.muted)
                }
            }
            if type.isAccessibilitySize { name }
            Segments(count: questions.count, done: answers.count, misses: test ? [] : answers.map { !$0.right })
            Text(test ? shortUnit(q.unit) : q.topic).topicLine()
            if test { Text("Answers and explanations come at the end.").font(.footnote).foregroundStyle(Palette.muted) }
            QuestionText(question: q)
            if checked && twoPages { ExplanationCard(text: q.explanation) }
        } right: {
            QuestionOptions(question: q, chosen: chosen, checked: checked) { chosen = $0 }
            if checked {
                VerdictView(question: q, chosen: chosen ?? 0, text: right ? "Right!" : "Not quite yet",
                            after: !right && node.kind == .boss ? "You’ll see this again before the result." : "")
                    .id("verdict")
                if !twoPages { ExplanationCard(text: q.explanation) }
            }
        } actions: {
            if !checked && !test {
                Button("Check", action: check)
                    .buttonStyle(.main)
                    .disabled(chosen == nil)
            } else {
                Button(onward, action: next)
                    .buttonStyle(.main)
                    .disabled(chosen == nil)
            }
        }
        // A fresh page for each question, scrolled to the top
        .id(index)
        .confirmationDialog("Leave this exam?", isPresented: $leaving, titleVisibility: .visible) {
            Button("Leave", role: .destructive) { model.close() }
            Button("Keep going", role: .cancel) {}
        } message: {
            Text("Your answers so far will not count.")
        }
    }
}

// MARK: Results

/// The result of a boss, tower or castle: passed or not, the score, and the topics to play again. The skip and gold
/// tests list each missed question instead.
struct ExamDoneView: View {
    @State private var cheered = false
    @Environment(AppModel.self) private var model
    @Environment(\.book) private var twoPages
    let node: MapNode
    let result: ExamResult
    let misses: [Miss]

    var body: some View {
        let right = result.answers.filter(\.right).count
        let passed = examPasses(result)
        let need = model.bank.map { Int((examRule(node, $0).pass * Double(result.answers.count) - 1e-9).rounded(.up)) } ?? 0
        let test = unitTestKind(node.id)
        let missed = test == nil ? missedTopics(result) : []
        let points = node.kind == .castle ? model.bank.flatMap { examScore($0, result.answers) } : nil
        // With nothing missed the right page would be empty, so the friend celebrates there
        let across = twoPages && passed && misses.isEmpty && missed.isEmpty
        Pages(friend: passed ? nil : .smile, centred: passed) {
            NightPanel {
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        if passed && !across { Celebration(seen: $cheered) } else { Spacer(minLength: 0) }
                        Bloom(total: result.answers.count, marks: result.answers.map(\.right))
                            .frame(width: 140, height: 140)
                    }
                    Text("\(node.examName) · \(node.unit.map(shortUnit) ?? node.worldName)")
                        .font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    Text(!passed ? "Not yet" : test == .skip ? "Skipped" : test == .gold ? "Gold" : "Passed").heading(44)
                    Text("\(right) of \(result.answers.count) right. \(need) needed to pass.")
                        .font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    if let test {
                        Text(afterword(test, passed)).font(.subheadline).foregroundStyle(.white.opacity(0.65))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if let points {
                        Text("Estimated exam score \(points) of 750 (600 passes).")
                            .font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    }
                }
            }
        } right: {
            if across { Celebration(size: 210, seen: $cheered) }
            if test != nil {
                ForEach(misses, id: \.question.id, content: miss)
            }
            if !missed.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text(passed ? "Worth another look" : "Play these stages again").font(.headline)
                    ForEach(missed, id: \.self) { t in
                        HStack(spacing: 10) {
                            Circle().fill(Palette.orange).frame(width: 10, height: 10)
                            Text(t).font(.subheadline)
                        }
                    }
                }
                .cardStyle()
            }
        } actions: {
            Button(passed ? "Continue on the map" : "Back to the map") { model.close() }.buttonStyle(.main)
            if !passed && test == nil {
                Button("Try again with new questions") { model.play(node) }.buttonStyle(.soft)
            }
        }
    }

    private func afterword(_ test: UnitTest, _ passed: Bool) -> String {
        switch (test, passed) {
        case (.skip, true): "This unit is passed. You can still play its lessons any time."
        case (.skip, false): "Nothing has changed. Start with the first lesson, or try again tomorrow."
        case (.gold, true): "You still knew it on a later day. This unit is gold now."
        case (.gold, false): "The unit stays passed, and each miss joins your fixes. Try again tomorrow."
        }
    }

    private func miss(_ m: Miss) -> some View {
        let q = m.question
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(q.topic).topicLine()
                Spacer(minLength: 0)
                SpeakButton(text: spoken("\(q.text) The best answer is: \(q.options[q.answer]). \(q.explanation)"),
                            label: "Read this question and its answer aloud")
            }
            Text(q.text).font(.headline).foregroundStyle(Palette.text)
            VStack(alignment: .leading, spacing: 8) { BothAnswers(question: q, chosen: m.chosen) }
                .foregroundStyle(Palette.retryInk)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Palette.retrySoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            Text(q.explanation).font(.body).foregroundStyle(Palette.text)
        }
        .fixedSize(horizontal: false, vertical: true)
        .cardStyle()
    }
}

/// Today's goal is met.
struct DoneView: View {
    @State private var cheered = false
    @Environment(AppModel.self) private var model

    var body: some View {
        let now = model.now
        let today = model.study.results.filter { dayOf($0.at) == dayOf(now) }
        let right = today.filter(\.right).count
        Pages(centred: true) {
            NightPanel {
                VStack(spacing: 6) {
                    HStack {
                        Celebration(seen: $cheered)
                        Bloom(total: max(today.count, dailyGoal), marks: today.map(\.right))
                            .frame(width: 140, height: 140)
                    }
                    Text("Today's goal").font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    Text("Done").heading(48)
                    Text("Short and often beats long and rare.").font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    HabitView(days: studyDays(model.study, now), dark: true).padding(.top, 6)
                }
                .frame(maxWidth: .infinity)
            }
        } right: {
            Row(spacing: 10) {
                tile("\(today.count)", "questions")
                tile("\(right)/\(today.count)", "right")
                tile("\(studyDays(model.study, now).days)", "study days")
            }
        } actions: {
            Button("Home") { model.close() }.buttonStyle(.main)
            Button("One more round") { model.playCurrent() }.buttonStyle(.soft)
        }
    }

    private func tile(_ value: String, _ label: String) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.title2.bold()).foregroundStyle(Palette.text)
            Text(label).font(.footnote).foregroundStyle(Palette.muted)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 14)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

/// Missed questions once more, each until it is right. Practice only: the first answer is the one on record.
struct AgainView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.book) private var twoPages
    @State private var line: [Question]
    @State private var index = 0
    @State private var chosen: Int?
    @State private var gate = TapGate()

    init(questions: [Question]) { _line = State(initialValue: questions) }

    var body: some View {
        let q = line[index]
        let last = index + 1 == line.count
        let next = {
            guard gate.pass() else { return }
            if last { model.finishAgain() } else {
                withAnimation(.spring(duration: 0.4)) { index += 1; chosen = nil }
            }
        }
        // Nothing to press before an answer, so the side strip offers the way out
        let side = chosen == nil
            ? SideAction(symbol: "forward.end.fill", label: "Skip for now") { if gate.pass() { model.finishAgain() } }
            : SideAction(symbol: "arrow.right", label: last ? "Continue" : "Next question", action: next)
        Pages(reveal: chosen != nil, side: side, friend: chosen == nil ? .smile : nil) {
            HStack {
                ModePill(text: "One more look · \(index + 1) of \(line.count)")
                Spacer()
                CloseButton(label: "Skip for now") { model.finishAgain() }
            }
            Text("Just practice. Your first answer is already saved.").font(.footnote).foregroundStyle(Palette.muted)
            QuestionText(question: q)
            if chosen != nil && twoPages { ExplanationCard(text: q.explanation) }
        } right: {
            QuestionOptions(question: q, chosen: chosen, checked: chosen != nil) { i in
                guard gate.pass(), chosen == nil else { return }
                if i == q.answer { Haptics.right() } else { Haptics.wrong() }
                withAnimation(.spring(duration: 0.4)) {
                    chosen = i
                    if i != q.answer { line.append(q) }
                }
            }
            if let chosen {
                VerdictView(question: q, chosen: chosen, text: chosen == q.answer ? "You’ve got it now" : "Not quite yet",
                            after: chosen == q.answer ? "" : "It comes back once more.")
                    .id("verdict")
                if !twoPages { ExplanationCard(text: q.explanation) }
            }
        } actions: {
            if chosen != nil { Button(last ? "Continue" : "Next question", action: next).buttonStyle(.main) }
        }
        .id(index)
    }
}

/// The end of a lesson or a fix: what was learned, what comes back and what is next.
struct StepDoneView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.book) private var twoPages
    let rounds: [Round]
    let answers: [Answer]

    var body: some View {
        let now = model.now
        let right = answers.filter(\.right).count
        let passed = answers.allSatisfy { $0.right && $0.sure }
        let fixing = rounds.count > 1
        let next = model.currentStop
        Pages(centred: true) {
            VStack(spacing: 14) {
                Guide(mood: passed ? .happy : .smile, size: twoPages ? 190 : 112)
                Text(passed ? "You climbed one step" : "Good work staying with it")
                    .font(.system(.largeTitle, design: .rounded, weight: .bold)).multilineTextAlignment(.center)
                    .foregroundStyle(Palette.text)
                HabitView(days: studyDays(model.study, now))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
        } right: {
            VStack(spacing: 0) {
                row(Palette.green, passed ? "Learned" : "Practised", fixing ? "\(right) of \(answers.count) right first time" : rounds[0].topic.topic)
                Divider()
                row(Palette.orange, "Coming back", fixing ? open : back(now))
                if let next {
                    Divider()
                    row(Palette.accent, "Next", next.topicName ?? "\(next.kind.examName)\(next.unit.map { " · " + shortUnit($0) } ?? "")")
                }
            }
            .cardStyle(padding: 6)
        } actions: {
            if next != nil {
                Button("Keep climbing") { model.playCurrent() }.buttonStyle(.main)
                Button("Stop here for today") { model.close() }.buttonStyle(.soft)
            } else {
                Button("Stop here for today") { model.close() }.buttonStyle(.main)
            }
        }
        .onAppear { if passed { Haptics.done() } }
    }

    /// What is left of a run of past mistakes
    private var open: String {
        let left = stillOpen(model.study, rounds.compactMap { $0.question?.id })
        return left == 0 ? "None. All cleared" : "\(left) \(left == 1 ? "question" : "questions"), on another day"
    }

    private func back(_ now: Millis) -> String {
        let progress = model.progress(rounds[0].topic)
        guard let at = [progress.dueAt, progress.independentAt].compactMap({ $0 }).min() else { return "Ready when you are" }
        let days = dayOf(at) - dayOf(now)
        return days <= 0 ? "Ready when you are" : days == 1 ? "Tomorrow" : "In \(days) days"
    }

    private func row(_ color: Color, _ label: String, _ text: String) -> some View {
        HStack(spacing: 12) {
            Circle().fill(color).frame(width: 10, height: 10)
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(.footnote).foregroundStyle(Palette.muted)
                Text(text).font(.body.weight(.semibold)).foregroundStyle(Palette.text)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .accessibilityElement(children: .combine)
    }
}
