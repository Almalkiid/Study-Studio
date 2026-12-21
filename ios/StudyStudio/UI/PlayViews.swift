import SwiftUI
import UIKit

enum Haptics {
    static func right() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func wrong() { UINotificationFeedbackGenerator().notificationOccurred(.error) }
    static func tap() { UISelectionFeedbackGenerator().selectionChanged() }
}

/// Whichever step of play is on screen, over the map.
struct PlayView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        BookReader { _ in
            ZStack {
                Palette.bg.ignoresSafeArea()
                switch model.session?.step {
                case .feed(let round)?:
                    FeedView(round: round, source: model.pack?.source ?? "Book")
                        .transition(.opacity)
                case .check(let round)?:
                    CheckView(round: round)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                case .exam(let node, let questions)?:
                    ExamView(node: node, questions: questions)
                        .transition(.opacity)
                case .examDone(let node, let result)?:
                    ExamDoneView(node: node, result: result)
                        .transition(.scale(scale: 0.95).combined(with: .opacity))
                case .done?:
                    DoneView().transition(.scale(scale: 0.95).combined(with: .opacity))
                case nil:
                    EmptyView()
                }
            }
        }
        .animation(.spring(duration: 0.45), value: model.session?.step)
    }
}

// MARK: Feed

/// Full-screen cards, one under the next, with a bar per card like stories. The next card appears once this one is answered.
struct FeedView: View {
    @Environment(AppModel.self) private var model
    let round: Round
    let source: String
    @State private var picks: [Int] = []
    @State private var page: String?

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
        let shown = Array(round.cards.prefix(picks.count + 1))
        return ScrollView(.vertical) {
            LazyVStack(spacing: 0) {
                ForEach(Array(shown.enumerated()), id: \.element.id) { i, card in
                    FeedCard(card: card, source: source, topic: round.topic, pick: i < picks.count ? picks[i] : nil,
                             footer: footers ? AnyView(footer(i)) : AnyView(EmptyView())) { choice in
                        pick(i, choice)
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 76)
                    .padding(.bottom, 8)
                    .containerRelativeFrame(.vertical)
                    .id(card.id)
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging)
        .scrollPosition(id: $page)
        .scrollIndicators(.hidden)
        .overlay(alignment: .top) { top }
    }

    /// The card on screen, by its place in the round
    private var visible: Int { page.flatMap { id in round.cards.firstIndex { $0.id == id } } ?? 0 }

    /// The round button in the side strip: next card once this one is answered, then on to the question
    private var sideButton: AnyView? {
        let i = visible
        guard i < picks.count else { return nil }
        let last = i + 1 >= round.cards.count
        return AnyView(
            Button {
                if last { model.go(.check(round)) } else { goTo(i + 1) }
            } label: {
                Image(systemName: last ? "arrow.right" : "chevron.down")
                    .font(.system(size: 20, weight: .bold))
                    .foregroundStyle(Palette.mainInk)
                    .frame(width: 52, height: 52)
                    .background(Palette.main, in: Circle())
                    .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel(last ? "Question time" : "Next card")
            .id(last)
        )
    }

    private var top: some View {
        VStack(spacing: 12) {
            Segments(count: round.cards.count, done: picks.count)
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
            if i + 1 < round.cards.count {
                Button { goTo(i + 1) } label: {
                    Label("Next card", systemImage: "chevron.down")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.muted)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .transition(.opacity)
            } else {
                Button { model.go(.check(round)) } label: {
                    Label("Question time", systemImage: "arrow.right")
                }
                .buttonStyle(.main)
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        // Nothing is held back before the answer, so the card reaches down to the bottom of the screen
    }

    private func pick(_ i: Int, _ choice: Int) {
        guard i == picks.count else { return }
        let card = round.cards[i]
        if card.kind == .explain { Haptics.tap() } else if choice == card.answer { Haptics.right() } else { Haptics.wrong() }
        withAnimation(.spring(duration: 0.35)) { picks.append(choice) }
        if i + 1 < round.cards.count {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) {
                // Only move on by itself if the person has not already scrolled
                if page == nil || page == card.id { goTo(i + 1) }
            }
        }
    }

    private func goTo(_ i: Int) {
        withAnimation(.spring(duration: 0.5)) { page = round.cards[i].id }
    }
}

/// One card. On two pages, the question sits on the left page and the choices on the right, so nothing crosses the fold.
struct FeedCard: View {
    @Environment(\.book) private var twoPages
    @Environment(\.foldX) private var foldX
    let card: Card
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
                .modifier(CardFace(tint: style.tint))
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
                    .modifier(CardFace(tint: style.tint))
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
                .modifier(CardFace(tint: style.tint))
                footer
            }
            .frame(maxWidth: 600)
            .frame(maxWidth: .infinity)
        }
    }

    private var header: some View {
        HStack {
            Label {
                Text(card.isBlank ? "Fill the blank" : style.label).font(.subheadline.weight(.bold))
            } icon: {
                Image(systemName: card.isBlank ? "photo.fill" : style.symbol)
                    .font(.system(size: 15, weight: .semibold))
                    .frame(width: 34, height: 34)
                    .background(style.soft, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            }
            .foregroundStyle(style.ink)
            Spacer()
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
        }
    }

    @ViewBuilder
    private var question: some View {
        Text(topic.topic).topicLine()
        Text(card.prompt)
            // A card with a drawing gives the drawing the room
            .font(.system(size: twoPages ? 30 : (drawing == nil ? 27 : 21), weight: .bold))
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
        if card.choices.count == 2 && !twoPages {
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
        VStack(alignment: .leading, spacing: 6) {
            if graded {
                Label(right ? "Correct" : "Not quite", systemImage: right ? "checkmark.circle.fill" : "xmark.circle.fill")
                    .font(.subheadline.weight(.bold))
            }
            Text(card.why).font(.body).fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(!graded ? Palette.text : right ? Palette.greenInk : Palette.redInk)
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(!graded ? Palette.track : right ? Palette.greenSoft : Palette.redSoft,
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

/// The rounded, softly tinted face of a feed card.
struct CardFace: ViewModifier {
    let tint: Color

    func body(content: Content) -> some View {
        content
            .background {
                ZStack {
                    Palette.card
                    RadialGradient(colors: [tint.opacity(0.16), .clear], center: .topTrailing, startRadius: 0, endRadius: 380)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 30, style: .continuous).strokeBorder(.primary.opacity(0.06)))
            .shadow(color: .black.opacity(0.08), radius: 18, y: 8)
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
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(border, lineWidth: 1.5))
            .opacity(mark == .dim ? 0.5 : 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .modifier(Shake(trigger: mark == .wrong))
        .scaleEffect(mark == .right ? 1.02 : 1)
        .animation(.spring(duration: 0.35, bounce: 0.5), value: mark == .right)
    }

    private var ink: Color { mark == .right ? Palette.greenInk : mark == .wrong ? Palette.redInk : Palette.text }
    private var fill: Color { mark == .right ? Palette.greenSoft : mark == .wrong ? Palette.redSoft : chosen ? Palette.track : Palette.card }
    private var border: Color { mark == .right ? Palette.green : mark == .wrong ? Palette.red : chosen ? Palette.main : Palette.edge }
}

/// A short side-to-side shake when an answer is wrong.
struct Shake: ViewModifier {
    let trigger: Bool
    @State private var phase: CGFloat = 0

    func body(content: Content) -> some View {
        content
            .offset(x: sin(phase * .pi * 4) * 6 * (1 - phase))
            .onChange(of: trigger) { _, now in
                guard now else { return }
                phase = 0
                withAnimation(.linear(duration: 0.35)) { phase = 1 }
            }
    }
}

// MARK: Exam questions

/// An exam question's text, as a card.
struct QuestionText: View {
    @Environment(\.book) private var twoPages
    let question: Question

    var body: some View {
        Text(question.text)
            .font(twoPages ? .title2.weight(.bold) : .title3.weight(.bold))
            .foregroundStyle(Palette.text)
            .fixedSize(horizontal: false, vertical: true)
            .cardStyle()
    }
}

/// An exam question's lettered options.
struct QuestionOptions: View {
    let question: Question
    let chosen: Int?
    let checked: Bool
    let onChoose: (Int) -> Void

    var body: some View {
        VStack(spacing: 10) {
            ForEach(Array(question.options.enumerated()), id: \.offset) { i, text in
                let mark: ChoiceButton.Mark = !checked ? .none : i == question.answer ? .right : i == chosen ? .wrong : .none
                Button { Haptics.tap(); onChoose(i) } label: {
                    HStack(alignment: .top, spacing: 12) {
                        Text(letter(i))
                            .font(.subheadline.weight(.heavy))
                            .frame(width: 28, height: 28)
                            .background(chosen == i && !checked ? Palette.main : Palette.track, in: Circle())
                            .foregroundStyle(chosen == i && !checked ? Palette.mainInk : Palette.muted)
                        Text(text).font(.body).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(mark == .right ? Palette.greenInk : mark == .wrong ? Palette.redInk : Palette.text)
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(mark == .right ? Palette.greenSoft : mark == .wrong ? Palette.redSoft : Palette.card,
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .strokeBorder(mark == .right ? Palette.green : mark == .wrong ? Palette.red : chosen == i ? Palette.main : Palette.edge, lineWidth: 1.5))
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressStyle())
                .disabled(checked)
            }
        }
    }
}

/// The one exam question that decides the next round.
struct CheckView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.book) private var twoPages
    @Environment(\.usesSideStrip) private var usesSide
    let round: Round
    @State private var chosen: Int?
    @State private var sure = true
    @State private var after: Study?
    @State private var teaching = false
    @State private var investigating = false
    @State private var planning = false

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
            if right && sure { Haptics.right() } else if !right { Haptics.wrong() } else { Haptics.tap() }
            withAnimation(.spring(duration: 0.4)) { after = model.finish(round, right: right, sure: sure) }
        }
        let side = after == nil
            ? SideAction(symbol: "checkmark", label: "Check", enabled: chosen != nil, action: check)
            : SideAction(symbol: "map.fill", label: "Back to the map") { model.afterCheck() }
        return Pages(reveal: after != nil, side: side) {
            HStack {
                ModePill(text: "One question")
                Spacer()
                if after == nil { CloseButton { model.close() } }
            }
            Text(round.topic.topic).topicLine()
            QuestionText(question: q)
            // On two pages the explanation sits under the question; on one, after the verdict
            if after != nil && twoPages {
                Text(q.explanation).font(.body).foregroundStyle(Palette.text).cardStyle()
            }
        } right: {
            QuestionOptions(question: q, chosen: chosen, checked: after != nil) { chosen = $0 }
            if after == nil && usesSide { surePicker }
            if after != nil {
                NoteView(text: verdict(q, right), ok: right)
                    .id("verdict")
                if !twoPages {
                    Text(q.explanation).font(.body).foregroundStyle(Palette.text).cardStyle()
                }
                Text(whatNext(right)).font(.subheadline).foregroundStyle(Palette.muted).frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)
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
                Button("Back to the map") { model.afterCheck() }.buttonStyle(.main)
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

    private func verdict(_ q: Question, _ right: Bool) -> String {
        if right { return sure ? "Right!" : "Right, but you weren't sure." }
        return "Not this time. You chose \(letter(chosen ?? 0)). The answer is \(letter(q.answer)): \(q.options[q.answer])"
    }

    private var scenario: Scenario? { scenarioFor(model.current?.subject ?? personalSubject, round.topic) }

    private func whatNext(_ right: Bool) -> String {
        if right && sure { return "Stage passed. The next stop on the map is open, and this one comes back when a review is due." }
        if let after, topicState(after, round.topic, model.now) == .weak {
            return "Marked weak. Play this stage again: each time brings a new angle and a different question."
        }
        return "Not passed yet. Play this stage again for another angle and a different question."
    }
}

/// A boss, tower or castle: mixed exam questions one at a time, each marked straight away with its explanation.
struct ExamView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.book) private var twoPages
    let node: MapNode
    let questions: [Question]
    @State private var index = 0
    @State private var chosen: Int?
    @State private var checked = false
    @State private var answers: [ExamAnswer] = []
    @State private var started = Date.now
    @State private var leaving = false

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
        let check = {
            if right { Haptics.right() } else { Haptics.wrong() }
            withAnimation(.spring(duration: 0.4)) {
                checked = true
                answers.append(ExamAnswer(id: q.id, topic: q.topic, unit: q.unit, right: right))
            }
        }
        let next = {
            if last {
                model.recordExam(node, ExamResult(id: node.id, at: model.now, answers: answers))
            } else {
                withAnimation(.spring(duration: 0.4)) {
                    index += 1
                    chosen = nil
                    checked = false
                }
            }
        }
        let side = !checked
            ? SideAction(symbol: "checkmark", label: "Check", enabled: chosen != nil, action: check)
            : SideAction(symbol: last ? "flag.checkered" : "arrow.right", label: last ? "See the result" : "Next question", action: next)
        return Pages(reveal: checked, side: side) {
            HStack {
                CloseButton(label: "Leave") { if answers.isEmpty { model.close() } else { leaving = true } }
                Spacer()
                ModePill(text: "\(node.kind.examName) · \(index + 1) of \(questions.count)")
                Spacer()
                if node.kind == .castle {
                    TimelineView(.periodic(from: .now, by: 30)) { ctx in
                        Text("\(Int(ctx.date.timeIntervalSince(started) / 60)) of 120 min")
                    }
                    .font(.footnote).foregroundStyle(Palette.muted)
                } else {
                    Text("\(answers.filter(\.right).count) right").font(.footnote).foregroundStyle(Palette.muted)
                }
            }
            Segments(count: questions.count, done: answers.count, misses: answers.map { !$0.right })
            Text(q.topic).topicLine()
            QuestionText(question: q)
            if checked && twoPages {
                Text(q.explanation).font(.body).foregroundStyle(Palette.text).cardStyle()
            }
        } right: {
            QuestionOptions(question: q, chosen: chosen, checked: checked) { chosen = $0 }
            if checked {
                NoteView(text: right ? "Right!" : "Not this time. The answer is \(letter(q.answer)).", ok: right)
                    .id("verdict")
                if !twoPages {
                    Text(q.explanation).font(.body).foregroundStyle(Palette.text).cardStyle()
                }
            }
        } actions: {
            if !checked {
                Button("Check", action: check)
                    .buttonStyle(.main)
                    .disabled(chosen == nil)
            } else {
                Button(last ? "See the result" : "Next question", action: next)
                    .buttonStyle(.main)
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

/// The result of a boss, tower or castle: passed or not, the score, and the topics to play again.
struct ExamDoneView: View {
    @Environment(AppModel.self) private var model
    let node: MapNode
    let result: ExamResult

    var body: some View {
        let right = result.answers.filter(\.right).count
        let passed = examPasses(result)
        let need = model.bank.map { Int((examRule(node, $0).pass * Double(result.answers.count) - 1e-9).rounded(.up)) } ?? 0
        let missed = missedTopics(result)
        let points = node.kind == .castle ? model.bank.flatMap { examScore($0, result.answers) } : nil
        Pages {
            NightPanel {
                VStack(alignment: .leading, spacing: 6) {
                    Bloom(total: result.answers.count, marks: result.answers.map(\.right))
                        .frame(width: 140, height: 140)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                    Text("\(node.kind.examName) · \(node.unit.map(shortUnit) ?? node.worldName)")
                        .font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    Text(passed ? "Passed" : "Not yet").font(.system(size: 44, weight: .bold))
                    Text("\(right) of \(result.answers.count) right. \(need) needed to pass.")
                        .font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    if let points {
                        Text("Estimated exam score \(points) of 750 (600 passes).")
                            .font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    }
                }
            }
        } right: {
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
            if !passed {
                Button("Try again with new questions") { model.play(node) }.buttonStyle(.soft)
            }
        }
        .onAppear { if passed { Haptics.right() } }
    }
}

/// Today's goal is met.
struct DoneView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        let now = model.now
        let today = model.study.results.filter { dayOf($0.at) == dayOf(now) }
        let right = today.filter(\.right).count
        Pages {
            NightPanel {
                VStack(spacing: 6) {
                    Bloom(total: max(today.count, dailyGoal), marks: today.map(\.right))
                        .frame(width: 200, height: 200)
                    Text("Today's goal").font(.subheadline).foregroundStyle(.white.opacity(0.65))
                    Text("Done").font(.system(size: 48, weight: .bold))
                    Text("Short and often beats long and rare.").font(.subheadline).foregroundStyle(.white.opacity(0.65))
                }
                .frame(maxWidth: .infinity)
            }
        } right: {
            HStack(spacing: 10) {
                tile("\(today.count)", "rounds")
                tile("\(right)/\(today.count)", "right")
                tile("\(streak(model.study, now))", "day streak")
            }
        } actions: {
            Button("Home") { model.close() }.buttonStyle(.main)
            Button("One more round") { model.playCurrent() }.buttonStyle(.soft)
        }
        .onAppear { Haptics.right() }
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
