import SwiftUI

// MARK: Concept evidence after a check

/// Where the concept stands after a check: mastery, why, and when it comes back.
struct ConceptCard: View {
    let progress: ConceptProgress
    let now: Millis

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: symbol).foregroundStyle(tint)
                Text("Concept · \(progress.mastery.rawValue)").font(.subheadline.weight(.bold)).foregroundStyle(Palette.text)
            }
            Text(progress.reason).font(.subheadline).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            if let at = progress.independentAt { row("Different question", at) }
            if let at = progress.dueAt { row("Next review", at) }
            if progress.reviewId != nil, let recall = progress.recall {
                Text("Estimated recall for the due question · \(Int((100 * recall).rounded()))%")
                    .font(.caption).foregroundStyle(Palette.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle()
    }

    private var symbol: String {
        switch progress.mastery {
        case .demonstrated: "checkmark.seal.fill"
        case .learning: "leaf.fill"
        case .needsReview: "arrow.triangle.2.circlepath"
        case .new: "sparkles"
        }
    }

    private var tint: Color {
        switch progress.mastery {
        case .demonstrated: Palette.greenInk
        case .needsReview: Palette.retryInk
        default: Palette.accent
        }
    }

    private func row(_ label: String, _ at: Millis) -> some View {
        Row(spacing: 4) {
            Text(label).font(.caption).foregroundStyle(Palette.muted)
            Spacer(minLength: 0)
            Text(when(at)).font(.caption.weight(.semibold)).foregroundStyle(Palette.text)
        }
    }

    private func when(_ at: Millis) -> String {
        if at <= now { return "Now" }
        let date = Date(timeIntervalSince1970: Double(at) / 1000)
        return date.formatted(.relative(presentation: .named))
    }
}

/// A coaching tool offered after a check
struct CoachButton: View {
    let symbol: String
    let title: String
    let hint: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Row(spacing: 12) {
                Image(systemName: symbol).font(.title3).foregroundStyle(Palette.accent).frame(minWidth: 30)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.body.weight(.semibold)).foregroundStyle(Palette.text)
                    Text(hint).font(.caption).foregroundStyle(Palette.muted).multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
                RowArrow()
            }
            .cardStyle()
        }
        .buttonStyle(PressStyle())
    }
}

// MARK: Teach it back

private let answerLimit = 1600

/// The study tip under a teach-back: the same wording as the web app's.
func studyTip(right: Bool, sure: Bool, history: [CheckResult]) -> String {
    let incorrect = history.filter { !$0.right }.count, unsure = history.filter { !$0.sure }.count
    if !right {
        if incorrect > 1 { return "You’ve missed this topic more than once. Take the first step in the explanation and work through it slowly. Where does your answer stop fitting?" }
        return sure
            ? "Your answer felt certain. Find one detail in the question that rules it out. What would have to change for your choice to work?"
            : "Compare your choice with the answer key. Which detail in the explanation helps you decide between them?"
    }
    if !sure {
        return unsure > 1
            ? "You’ve marked this topic unsure several times. Cover the explanation and give one reason your choice works. Then check it against the original."
            : "You found the right answer. Before looking back, say which clue made you choose it."
    }
    return incorrect > 0
        ? "You got this one after earlier misses. Describe the step that made the difference and try it with a different example."
        : "Change one detail in the question. Would your answer still hold? Explain why."
}

private let rubric: [(String, String)] = [
    ("Accuracy", "Does my conclusion agree with the answer key?"),
    ("Completeness", "Did I include the decisive detail and any conditions?"),
    ("Logical reasoning", "Can someone follow each step from the clue to the answer?"),
    ("Practical application", "Can I show how this idea works in a second example?"),
    ("Clarity", "Would a beginner understand each term I used?"),
]

/// Explain the idea in your own words, compare it with the source, then rate how clear it was.
/// Only the rating is kept; the words stay on this screen.
struct TeachBackSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let question: Question
    let right: Bool
    let sure: Bool
    let study: Study
    @State private var answer = ""
    @State private var followUp: String?
    @State private var reviewing = false
    @State private var rating: TeachRating?
    @FocusState private var typing: Bool

    private var tip: String {
        studyTip(right: right, sure: sure,
                 history: study.results.filter { $0.unit == question.unit && $0.topic == question.topic })
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let rating {
                        NoteView(text: "Your self-rating · \(rating.label)", ok: true)
                    }
                    if reviewing { review } else { draft }
                }
                .padding(20)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
            .background(Palette.bg)
            .navigationTitle("Teach it back")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }

    @ViewBuilder
    private var draft: some View {
        Text(followUp ?? "Explain this to a beginner. What detail decides the answer, why does it matter and where else would you use it?")
            .font(.headline).foregroundStyle(Palette.text).fixedSize(horizontal: false, vertical: true)
        TextEditor(text: $answer)
            .focused($typing)
            .frame(minHeight: 180)
            .padding(10)
            .scrollContentBackground(.hidden)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Palette.edge))
            .onChange(of: answer) { _, text in if text.count > answerLimit { answer = String(text.prefix(answerLimit)) } }
            .accessibilityLabel("Your explanation")
        Text("Study Studio keeps this draft only while this screen is open. You can dictate with the keyboard's microphone.")
            .font(.caption).foregroundStyle(Palette.muted)
        Button("Review it myself") {
            typing = false
            withAnimation(.snappy) { reviewing = true }
        }
        .buttonStyle(.main)
        .disabled(answer.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }

    @ViewBuilder
    private var review: some View {
        Text("Compare your explanation").font(.title3.bold())
        VStack(alignment: .leading, spacing: 4) {
            Text("“\(answer.trimmingCharacters(in: .whitespacesAndNewlines))”").font(.body).italic()
            Text("Your words").font(.caption).foregroundStyle(Palette.muted)
        }
        .cardStyle()
        VStack(alignment: .leading, spacing: 10) {
            Text("Trace the answer").font(.caption.weight(.bold)).foregroundStyle(Palette.muted)
            step("Question", question.text)
            step("Source explanation", question.explanation.isEmpty ? "Compare your reasoning with the answer below." : question.explanation)
            step("Answer key", question.options[question.answer], strong: true)
        }
        .cardStyle()
        VStack(alignment: .leading, spacing: 10) {
            ForEach(rubric, id: \.0) { title, prompt in
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.subheadline.weight(.bold))
                    Text(prompt).font(.subheadline).foregroundStyle(Palette.muted)
                }
            }
        }
        .cardStyle()
        VStack(alignment: .leading, spacing: 4) {
            Text("One more thought").font(.subheadline.weight(.bold))
            Text(tip).font(.subheadline).fixedSize(horizontal: false, vertical: true)
        }
        .cardStyle()
        Button("Revise my explanation") {
            followUp = tip
            withAnimation(.snappy) { reviewing = false }
        }
        .buttonStyle(.soft)
        if rating == nil {
            Text("How clear is your explanation?").font(.headline)
            Text("This adds one self-rating to your plan. Your wording stays out of your progress.")
                .font(.caption).foregroundStyle(Palette.muted)
            Row(spacing: 10) {
                ForEach(TeachRating.allCases, id: \.self) { r in
                    Button(r.label) {
                        guard rating == nil else { return }
                        model.record(.teach(unit: question.unit, topic: question.topic, rating: r, at: model.now, eventId: newEventId()))
                        Haptics.tap()
                        withAnimation(.snappy) { rating = r }
                    }
                    .buttonStyle(.soft)
                }
            }
        }
    }

    private func step(_ label: String, _ text: String, strong: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundStyle(Palette.muted)
            Text(text).font(strong ? .body.weight(.bold) : .body).fixedSize(horizontal: false, vertical: true)
        }
    }
}

// MARK: Cases

/// Two decisions on a case, then a reflection on your reasoning. Saving it never changes grades or review dates.
struct CaseSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let item: Scenario
    let topic: TopicPack
    /// Full screen on an open book: the first decision on the left page, the rest on the right
    var twoPages = false
    @State private var first: Int?
    @State private var second: Int?
    @State private var reason: CaseReason?
    @State private var saved = false
    @State private var gate = TapGate()

    var body: some View {
        NavigationStack {
            Group {
                if twoPages {
                    Pages { opening } right: { rest } actions: { EmptyView() }
                } else {
                    ScrollViewReader { proxy in
                        ScrollView {
                            VStack(alignment: .leading, spacing: 16) { opening; rest }
                                .padding(20)
                                .frame(maxWidth: 640)
                                .frame(maxWidth: .infinity)
                        }
                        .onChange(of: first) { _, v in if v != nil { withAnimation { proxy.scrollTo("second", anchor: .top) } } }
                        .onChange(of: second) { _, v in if v != nil { withAnimation { proxy.scrollTo("result", anchor: .top) } } }
                    }
                }
            }
            .background(Palette.bg)
            .navigationTitle("Investigate")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }

    @ViewBuilder
    private var opening: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(kindLine).topicLine()
            Text(item.title).font(.title2.bold())
        }
        Decision(step: "01 · Make a decision", probe: item.opening, selected: picking($first))
    }

    @ViewBuilder
    private var rest: some View {
        if let first {
            Decision(step: item.id == "lesson" ? "02 · Another example"
                        : first == item.opening.answer ? "02 · New conditions" : "02 · Recheck the basics",
                     probe: item.followUp(first), selected: picking($second))
                .id("second")
        }
        if let first, let second { result(item.outcome(first, second)).id("result") }
    }

    /// The page moves up to the next decision, so a second tap right behind a pick must not decide that one too
    private func picking(_ choice: Binding<Int?>) -> Binding<Int?> {
        Binding { choice.wrappedValue } set: { if gate.pass() { choice.wrappedValue = $0 } }
    }

    private var kindLine: String {
        item.id == "lesson" ? "Source practice · Two decisions"
            : item.id.hasPrefix("audit-") ? "Illustrative audit case · Two decisions" : "Field case · Two decisions"
    }

    @ViewBuilder
    private func result(_ outcome: (right: Bool, note: String)) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("\(outcome.note) Compare \(item.distinction).").font(.subheadline.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
            if saved, let reason {
                NoteView(text: "Reflection recorded · \(caseReasons[reason]?.label ?? "")", ok: true)
            } else {
                Text("What best describes your reasoning?").font(.headline)
                ForEach(CaseReason.allCases, id: \.self) { r in
                    Button { withAnimation(.snappy) { reason = r } } label: {
                        HStack {
                            Text(caseReasons[r]?.label ?? r.rawValue).foregroundStyle(Palette.text)
                            Spacer()
                            if reason == r { Image(systemName: "checkmark").foregroundStyle(Palette.accent) }
                        }
                        .padding(.vertical, 10).padding(.horizontal, 14)
                        .background(reason == r ? Palette.track : Palette.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(PressStyle())
                }
                if let reason, let action = caseReasons[reason]?.action {
                    NoteView(text: action, ok: true)
                }
                Text("Save the outcome and your reflection to this topic. Grades and review dates stay the same.")
                    .font(.caption).foregroundStyle(Palette.muted)
                Button("Save reflection") {
                    guard let reason, !saved, gate.pass() else { return }
                    model.record(.caseStudy(unit: topic.unit, topic: topic.topic, caseId: item.id, right: outcome.right,
                                            reason: reason, at: model.now, eventId: newEventId()))
                    Haptics.done()
                    withAnimation(.snappy) { saved = true }
                }
                .buttonStyle(.main)
                .disabled(reason == nil)
            }
            Button("Replay case") {
                guard gate.pass() else { return }
                withAnimation(.snappy) { first = nil; second = nil; reason = nil; saved = false }
            }
            .buttonStyle(.soft)
        }
        .cardStyle()
    }
}

private struct Decision: View {
    let step: String
    let probe: Probe
    @Binding var selected: Int?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(step).font(.caption.weight(.bold)).foregroundStyle(Palette.muted)
                Spacer(minLength: 0)
                SpeakButton(text: spokenDecision, label: "Read this decision aloud")
            }
            Text(probe.prompt).font(.headline).fixedSize(horizontal: false, vertical: true)
            if let selected {
                let right = selected == probe.answer
                VStack(alignment: .leading, spacing: 6) {
                    Label("\(right ? "Correct" : "Revisit") · \(probe.choices[selected])", systemImage: right ? "checkmark" : "xmark")
                        .font(.subheadline.weight(.bold))
                    if !right { Text("Key · \(probe.choices[probe.answer])").font(.subheadline) }
                    Text(probe.why).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                }
                .foregroundStyle(right ? Palette.greenInk : Palette.retryInk)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(right ? Palette.greenSoft : Palette.retrySoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            } else {
                ForEach(Array(probe.choices.enumerated()), id: \.offset) { i, choice in
                    ChoiceButton(text: choice, mark: .none, chosen: false) {
                        Haptics.tap()
                        Speaker.shared.stop()
                        withAnimation(.snappy) { selected = i }
                    }
                }
            }
        }
        .cardStyle()
    }

    /// The decision, or once it is made, why
    private var spokenDecision: String {
        selected == nil ? spoken("\(probe.prompt) \(spokenList(probe.choices))")
            : spoken("The key is: \(probe.choices[probe.answer]). \(probe.why)")
    }
}

// MARK: My plan

/// The next lessons to practise, with why. A voluntary path: it never unlocks challenges or changes reviews.
struct PlanSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var focus = Focus.balanced
    @State private var count = 3
    @State private var gate = TapGate()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let course = model.current, let bank = course.bank, let pack = course.pack {
                        let steps = Array(planFor(course.subject, pack, bank, model.study, model.now, focus).prefix(count))
                        Text("Your plan adjusts after each check. You can practise ahead of the map.")
                            .font(.subheadline).foregroundStyle(Palette.muted)
                        Picker("Study focus", selection: $focus) {
                            ForEach(Focus.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                        }
                        .pickerStyle(.segmented)
                        Picker("Lessons to suggest", selection: $count) {
                            ForEach([1, 3, 5], id: \.self) { Text("\($0) \($0 == 1 ? "lesson" : "lessons")").tag($0) }
                        }
                        .pickerStyle(.segmented)
                        if steps.isEmpty {
                            NoteView(text: empty, ok: true)
                        }
                        ForEach(Array(steps.enumerated()), id: \.offset) { i, step in
                            Button {
                                guard gate.pass() else { return }
                                dismiss()
                                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                                    model.play(unit: step.topic.unit, topic: step.topic.topic)
                                }
                            } label: { row(i + 1, step) }
                            .buttonStyle(PressStyle())
                        }
                        ProfileCard(profile: learningProfile(model.study, model.now))
                    }
                }
                .padding(20)
                .frame(maxWidth: 640)
                .frame(maxWidth: .infinity)
            }
            .background(Palette.bg)
            .navigationTitle("My plan")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }

    private var empty: String {
        switch focus {
        case .newTopics: "No new topics left in the loaded lessons."
        case .catchUp: "No catch-up lessons right now. Try a new topic or come back when a review is due."
        case .balanced: "No lessons due right now. Check the map for challenges."
        }
    }

    private func row(_ n: Int, _ step: PlanStep) -> some View {
        Row(alignment: .top, spacing: 14) {
            Text("\(n)").font(.system(size: 17, weight: .semibold).monospacedDigit()).foregroundStyle(.white)
                .frame(width: 32, height: 32).background(Palette.accent, in: Circle())
            VStack(alignment: .leading, spacing: 4) {
                Text(step.approach.uppercased()).font(.caption2.weight(.heavy)).foregroundStyle(Palette.accent)
                Text(step.topic.topic).font(.headline).foregroundStyle(Palette.text).multilineTextAlignment(.leading)
                Text(shortUnit(step.topic.unit)).font(.caption).foregroundStyle(Palette.muted)
                Text(step.reason).font(.subheadline).foregroundStyle(Palette.muted).multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
            Image(systemName: "play.circle.fill").font(.title2).foregroundStyle(Palette.accent)
        }
        .cardStyle()
    }
}

/// Descriptive counts of your checks, confidence and reflections.
struct ProfileCard: View {
    let profile: LearningProfile

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Your learning profile").font(.headline)
            Text("All time · \(count(profile.checks, "lesson check")) across \(count(profile.days, "study day"))")
                .font(.caption).foregroundStyle(Palette.muted)
            if profile.checks == 0 {
                Text("Complete a lesson check to start tracking accuracy and confidence. Return to the same question after a day to see how much you remember.")
                    .font(.subheadline).foregroundStyle(Palette.muted)
            } else {
                Row(spacing: 10) {
                    tile(ratio(profile.first), "First tries correct")
                    tile(ratio(profile.delayed), "24h+ returns correct")
                }
                weeks
                VStack(alignment: .leading, spacing: 4) {
                    Text("Confidence").font(.subheadline.weight(.bold))
                    if profile.confident > 0 {
                        Text("\(count(profile.confidentMisses, "miss", "misses")) in \(count(profile.confident, "answer")) marked Sure.")
                            .font(.subheadline)
                    }
                    if profile.checks > profile.confident {
                        Text("Correct when unsure · \(profile.unsureCorrect)/\(profile.checks - profile.confident)").font(.subheadline)
                    }
                    Text(profile.confidentMisses > 0 ? "Before marking Sure, try explaining why the closest alternative fails."
                         : profile.unsureCorrect > 0 ? "For an unsure answer, identify which detail would settle it."
                         : "Keep choosing confidence before you check the answer.")
                        .font(.caption).foregroundStyle(Palette.muted)
                }
            }
            if let r = profile.reflection {
                VStack(alignment: .leading, spacing: 4) {
                    Text("In your own reflections").font(.subheadline.weight(.bold))
                    Text("You chose “\(r.label)” on \(r.days) different days.").font(.subheadline)
                    Text(r.action).font(.caption).foregroundStyle(Palette.muted)
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Other practice").font(.subheadline.weight(.bold))
                Text("\(count(profile.cases, "case reflection")) · \(count(profile.explanations, "teach-back")) · \(count(profile.snapshots, "imported topic summary", "imported topic summaries"))")
                    .font(.subheadline)
                Text("These can suggest lessons. Only graded work affects concept mastery and review dates.")
                    .font(.caption).foregroundStyle(Palette.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardStyle()
    }

    private var weeks: some View {
        let peak = max(1, profile.weeks.map(\.checks).max() ?? 1)
        let labels = ["3w ago", "2w ago", "1w ago", "Last 7d"]
        return VStack(alignment: .leading, spacing: 6) {
            Text("Weekly checks").font(.subheadline.weight(.bold))
            HStack(alignment: .bottom, spacing: 12) {
                ForEach(0..<4, id: \.self) { i in
                    let w = profile.weeks[i]
                    VStack(spacing: 4) {
                        Text("\(w.checks)").font(.caption.weight(.bold))
                        ZStack(alignment: .bottom) {
                            RoundedRectangle(cornerRadius: 5).fill(Palette.track)
                            RoundedRectangle(cornerRadius: 5).fill(Palette.accent)
                                .frame(height: w.checks == 0 ? 0 : 60 * CGFloat(w.correct) / CGFloat(peak))
                        }
                        .frame(height: 60 * CGFloat(w.checks) / CGFloat(peak) + 2)
                        Text(labels[i]).font(.caption2).foregroundStyle(Palette.muted)
                        Text("\(w.correct) right").font(.caption2).foregroundStyle(Palette.muted)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .frame(minHeight: 110, alignment: .bottom)
            // Four narrow columns: past this size the words would break apart
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            .accessibilityElement(children: .combine)
        }
    }

    private func tile(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.title3.bold())
            Text(label).font(.caption).foregroundStyle(Palette.muted)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.track, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func ratio(_ t: Tally) -> String { t.total == 0 ? "—" : "\(t.correct)/\(t.total)" }
    private func count(_ n: Int, _ item: String, _ plural: String? = nil) -> String {
        "\(n) \(n == 1 ? item : plural ?? item + "s")"
    }
}
