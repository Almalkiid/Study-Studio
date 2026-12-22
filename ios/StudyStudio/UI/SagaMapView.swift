import SwiftUI

/// The path, climbing from the bottom: World 1 at the bottom, the castle at the top.
struct SagaMapView: View {
    @Environment(AppModel.self) private var model
    let proxy: ScrollViewProxy
    /// On two pages the stop's details go on the right page instead of a sheet across the fold
    var onPick: ((MapNode) -> Void)? = nil
    /// The map has a scrolling window of its own, so it always opens at the stop reached
    var window = false
    @State private var selected: MapNode?
    @Environment(\.dynamicTypeSize) private var type

    private static let shift: [CGFloat] = [0, 1, 2, 1, 0, -1, -2, -1]

    var body: some View {
        let nodes = model.nodes
        let status = statusOf(nodes, model.study, model.now)
        let worlds = nodes.map(\.world).uniqued()
        let current = nodes.first { status[$0.id]?.current == true }
        let fixes = model.pack.flatMap { pack in model.bank.map { fixRounds(pack, $0, model.study, model.now) } } ?? [:]
        VStack(spacing: 16) {
            ForEach(worlds.reversed(), id: \.self) { w in
                world(w, nodes.filter { $0.world == w }, status, fixes, lastStop: nodes.last?.id)
            }
            if current == nil {
                Text("You've cleared every stop that has cards. The next units' cards are on the way. Stages that glow are due for review.")
                    .font(.subheadline).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                    .padding(.horizontal)
            }
        }
        .onAppear {
            // On one long page, the day opens at the top, where the goal and the one-minute start are
            guard let current, onPick != nil || window || model.quickStart == nil else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { proxy.scrollTo(current.id, anchor: .center) }
        }
        // The current stop moves when a stage is passed or progress arrives from another device
        .onChange(of: current?.id) { _, id in
            guard let id else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                withAnimation(.spring(duration: 0.6)) { proxy.scrollTo(id, anchor: .center) }
            }
        }
        .sheet(item: $selected) { node in
            ScrollView {
                StopSheet(node: node, status: status[node.id] ?? NodeStatus()) { node in
                    guard selected != nil else { return }
                    selected = nil
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { model.play(node) }
                }
            }
            .scrollBounceBehavior(.basedOnSize)
            .presentationDetents(type.isAccessibilitySize ? [.large] : [.height(300), .medium])
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(30)
        }
    }

    private func world(_ w: Int, _ own: [MapNode], _ status: [String: NodeStatus], _ fixes: [String: [Round]], lastStop: String?) -> some View {
        let style = WorldStyle.of(w)
        let passed = own.filter { $0.playable && status[$0.id]?.passed == true }.count
        let stars = own.reduce(0) { $0 + (status[$1.id]?.stars ?? 0) }
        let indexed = Array(own.enumerated())
        return VStack(spacing: 0) {
            // Climbing: the last stop of the world sits at the top, under nothing but the world above
            VStack(spacing: 0) {
                ForEach(indexed.reversed(), id: \.element.id) { i, n in
                    stop(n, i, w, own, status, fixes, style)
                }
            }
            .backgroundPreferenceValue(StopCentres.self) { stops in
                GeometryReader { geo in
                    Trail(stops: stops.map { geo[$0] }, size: geo.size, last: own.last?.id == lastStop, style: style)
                }
            }
            banner(w, own[0].worldName, passed: passed, of: own.count, stars: stars, style: style)
                .padding(.top, 8)
        }
        .padding(.horizontal, 12).padding(.top, 20).padding(.bottom, 12)
        .background { Land(style: style) }
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    private func banner(_ w: Int, _ name: String, passed: Int, of total: Int, stars: Int, style: WorldStyle) -> some View {
        Row(spacing: 12) {
            Scenery(style: style, index: 0, size: 38)
                .frame(width: 44, height: 44)
                .background(.white.opacity(0.2), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("World \(w + 1) · \(style.land)").font(.caption.weight(.semibold)).textCase(.uppercase)
                Text(name).font(.headline).lines(2)
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 2) {
                Text("\(passed)/\(total)").font(.subheadline.weight(.heavy))
                Label("\(stars)", systemImage: "star.fill").font(.caption.weight(.bold))
            }
        }
        .foregroundStyle(.white)
        .padding(14)
        // The darker edge colour, because white text is too faint on the lighter one
        .background(style.edge, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .background(.black.opacity(0.3), in: RoundedRectangle(cornerRadius: 22, style: .continuous).offset(y: 5))
        .background(style.edge, in: RoundedRectangle(cornerRadius: 22, style: .continuous).offset(y: 5))
        .padding(.bottom, 5)
    }

    @ViewBuilder
    private func stop(_ n: MapNode, _ i: Int, _ w: Int, _ own: [MapNode], _ status: [String: NodeStatus],
                      _ fixes: [String: [Round]], _ style: WorldStyle) -> some View {
        let st = status[n.id] ?? NodeStatus()
        let shift = Self.shift[i % Self.shift.count]
        let sceneryLeft = shift > 0 || (shift == 0 && i % 16 < 8)
        let friendRight = shift < 0 || (shift == 0 && sceneryLeft)
        let firstOfUnit = n.unit != nil && (i == 0 || own[i - 1].unit != n.unit)
        let skip = firstOfUnit ? skipTest(own, status, model.study, n.unit!, model.now) : nil
        let goldReady = st.gold == .ready && !st.current
        VStack(spacing: 0) {
            if n.kind == .castle { areaLine("The final exam", style) }
            ZStack {
                // The friend beside the current stop takes the scenery's place when both would be on one side
                if !st.current || shift == 0 {
                    Scenery(style: style, index: i)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: sceneryLeft ? .topLeading : .topTrailing)
                        .padding(.horizontal, -4)
                }
                // The smaller one hangs down towards the stop below, so it also stays away from a friend there
                if i % 3 == 0 && !st.current && !(i > 0 && status[own[i - 1].id]?.current == true) {
                    Scenery(style: style, index: i + 3, size: 62)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: sceneryLeft ? .bottomLeading : .bottomTrailing)
                        .padding(.horizontal, 62).offset(y: 8)
                }
                VStack(spacing: 6) {
                    if st.current || goldReady {
                        Text(goldReady ? "GOLD TEST" : n.kind == .stage ? "START" : "TAKE IT")
                            .font(.caption.weight(.heavy))
                            .foregroundStyle(style.edge)
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(.white, in: Capsule())
                            .background(style.edge.opacity(0.35), in: Capsule().offset(y: 3))
                            .modifier(Bob())
                    }
                    NodeButton(node: n, status: st, style: style) {
                        if let onPick { onPick(n) } else { selected = n }
                    }
                    .anchorPreference(key: StopCentres.self, value: .center) { [$0] }
                    .overlay(alignment: friendRight ? .bottomTrailing : .bottomLeading) {
                        if st.current {
                            Guide(size: 84).modifier(Bob()).offset(x: friendRight ? 88 : -88, y: 8).allowsHitTesting(false)
                        }
                    }
                    if st.skipped || st.gold != nil {
                        Text(st.skipped ? "Skipped" : st.gold == .won ? "Gold" : "Passed")
                            .font(.caption.weight(.bold)).foregroundStyle(style.ink).onPath()
                            .padding(.top, 8).accessibilityHidden(true)
                    } else if n.kind == .stage && st.passed {
                        HStack(spacing: 2) {
                            ForEach(1...3, id: \.self) { k in
                                Image(systemName: "star.fill")
                                    .font(.system(size: 13))
                                    .foregroundStyle(k <= st.stars ? Color(hex: 0xf5b400) : Palette.muted.opacity(0.45))
                            }
                        }
                        .onPath().padding(.top, 5).accessibilityHidden(true)
                    }
                }
                .offset(x: shift * 46)
            }
            .frame(minHeight: 118)
            .id(n.id)
            if n.kind == .boss, let unit = n.unit {
                SideStops(unit: unit, fixes: fixes[unit] ?? [],
                          stop: caseStop(model.current?.subject ?? personalSubject, own, status, model.study, unit), ink: style.ink)
            }
            if firstOfUnit, let unit = n.unit { areaLine(shortUnit(unit), style) }
            if let skip {
                Button { model.play(skip) } label: {
                    Text("Know this unit? Take the skip test")
                        .font(.footnote.weight(.bold)).foregroundStyle(style.ink).multilineTextAlignment(.center)
                        .padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 44)
                        .background(Palette.card, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 15, style: .continuous).strokeBorder(Palette.edge, lineWidth: 2))
                        .background(Palette.edge, in: RoundedRectangle(cornerRadius: 15, style: .continuous).offset(y: 3))
                }
                .buttonStyle(PressStyle())
                .accessibilityLabel("Know this unit? Take the skip test · \(shortUnit(skip.unit ?? ""))")
                .padding(.bottom, 14)
            }
        }
    }

    private func areaLine(_ text: String, _ style: WorldStyle) -> some View {
        HStack(spacing: 10) {
            Capsule().fill(style.base.opacity(0.3)).frame(minWidth: 12, maxHeight: 2)
            Text(text).font(.caption.weight(.heavy)).textCase(.uppercase).kerning(0.4)
                .foregroundStyle(style.ink).lines(2).multilineTextAlignment(.center)
                .minimumScaleFactor(0.8).onPath().layoutPriority(1)
            Capsule().fill(style.base.opacity(0.3)).frame(minWidth: 12, maxHeight: 2)
        }
        .padding(.vertical, 10)
    }
}

/// Optional stops before a unit's boss: old mistakes that are ready, and a case. They never block the path.
/// Rounded squares, so they read as different from the path itself.
struct SideStops: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dynamicTypeSize) private var type
    let unit: String
    let fixes: [Round]
    let stop: CaseStop?
    let ink: Color

    var body: some View {
        if !fixes.isEmpty || stop != nil {
            Row(alignment: .top, stacked: .center, spacing: 30) {
                if !fixes.isEmpty {
                    square("arrow.triangle.2.circlepath", fixes.count == 1 ? "Fix 1 past mistake" : "Fix \(fixes.count) past mistakes",
                           (0x6aa8ff, 0x2f7fe0, 0x1c5cab)) { model.ask(fixes) }
                }
                if let stop {
                    square("briefcase.fill", stop.done ? "Case · Done" : "Case", (0xffa27c, 0xe4602c, 0xc24d1d)) { model.go(.caseStudy(stop.topic)) }
                }
            }
            .padding(.top, 14).padding(.bottom, 22)
        }
    }

    private func square(_ symbol: String, _ title: String, _ colors: (UInt32, UInt32, UInt32), action: @escaping () -> Void) -> some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return VStack(spacing: 14) {
            Button(action: action) {
                Image(systemName: symbol)
                    .font(.system(size: 26, weight: .bold)).foregroundStyle(.white)
                    .frame(width: 70, height: 64)
                    .background {
                        Coin(shape: shape, colors: (Color(hex: colors.0), Color(hex: colors.1), Color(hex: colors.2)), size: CGSize(width: 70, height: 64))
                    }
            }
            .buttonStyle(NodePressStyle())
            .accessibilityLabel("\(title) · \(shortUnit(unit))")
            Text(title).font(.caption.weight(.bold)).foregroundStyle(ink).multilineTextAlignment(.center).onPath()
                .frame(width: type.isAccessibilitySize ? 240 : 96).accessibilityHidden(true)
        }
    }
}

/// A raised round stop that presses down when tapped.
struct NodeButton: View {
    let node: MapNode
    let status: NodeStatus
    let style: WorldStyle
    let action: () -> Void
    @State private var glow = false
    @Environment(\.accessibilityReduceMotion) private var still

    private var state: String {
        !node.playable ? "soon" : status.current ? "current" : status.passed ? "passed" : status.unlocked ? "open" : "locked"
    }

    private var colors: (top: Color, base: Color, edge: Color) {
        if state == "soon" || state == "locked" { return (top: Color(hex: 0xeef0f3), base: Color(hex: 0xd3d8df), edge: Color(hex: 0xa9b1bc)) }
        // A passed boss is violet until its gold test
        if state == "passed" && status.gold != nil && status.gold != .won { return (top: Color(hex: 0xa99cff), base: Color(hex: 0x6d5cff), edge: Color(hex: 0x4b3bd6)) }
        if state == "passed" { return (top: Color(hex: 0xffe27a), base: Color(hex: 0xf5b400), edge: Color(hex: 0xb07800)) }
        if node.kind == .castle { return (top: Color(hex: 0xffe27a), base: Color(hex: 0xf5a500), edge: Color(hex: 0xb06a00)) }
        return (top: style.top, base: style.coin, edge: style.rim)
    }

    /// At least 3 to 1 on the coin: white on the colours, brown on gold. A locked stop stays faint on purpose.
    private var ink: Color {
        if state == "soon" || state == "locked" { return Color(hex: 0x9aa3ae) }
        let gold = node.kind == .castle || (state == "passed" && (status.gold == nil || status.gold == .won))
        return gold ? Color(hex: 0x633c00) : .white
    }

    private var symbol: String {
        if state == "soon" || state == "locked" { return node.kind == .stage ? "lock.fill" : node.kind == .castle ? "crown.fill" : "lock.fill" }
        switch node.kind {
        case .castle: return "crown.fill"
        case .boss: return status.gold == .won ? "crown.fill" : "shield.lefthalf.filled"
        case .tower: return "building.columns.fill"
        case .stage: return status.due || status.needsReview ? "arrow.triangle.2.circlepath" : "star.fill"
        }
    }

    private var size: CGFloat { node.kind == .stage ? 72 : node.kind == .castle ? 96 : 84 }

    private var title: String {
        switch node.kind {
        case .boss: "Boss · \(shortUnit(node.unit ?? "").components(separatedBy: " · ")[0])" + (status.gold.map { " · \(goldName($0))" } ?? "")
        case .tower: "World tower · \(node.worldName)"
        case .castle: "Final castle · Mock exam"
        case .stage: "Stage \(node.number) · \(node.topicName ?? "")" + (status.skipped ? " · Skipped" : status.passed ? " · \(status.stars) of 3 stars" : "")
        }
    }

    private func goldName(_ gold: NodeStatus.Gold) -> String {
        switch gold {
        case .won: "Gold"
        case .ready: "Passed, gold test ready"
        case .later: "Passed"
        }
    }

    var body: some View {
        Button(action: action) {
            ZStack {
                Coin(shape: Circle(), colors: colors, size: CGSize(width: size, height: size))
                Image(systemName: symbol)
                    .font(.system(size: size * 0.36, weight: .bold))
                    .foregroundStyle(ink)
            }
            .frame(width: size, height: size)
            .background {
                if status.current || status.due {
                    Circle().fill((status.due ? Color(hex: 0xffc61a) : colors.base).opacity(glow ? 0.35 : 0.1))
                        .frame(width: size + 30, height: size + 30)
                        .offset(y: 4)
                }
            }
        }
        .buttonStyle(NodePressStyle())
        .accessibilityLabel(title)
        .onAppear {
            guard status.current || status.due, !still else { return }
            withAnimation(.easeInOut(duration: 1.2).repeatForever(autoreverses: true)) { glow = true }
        }
    }
}

struct NodePressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .offset(y: configuration.isPressed ? 6 : 0)
            .animation(.spring(duration: 0.15), value: configuration.isPressed)
            .sensoryFeedback(.impact(weight: .medium), trigger: configuration.isPressed) { _, pressed in pressed }
    }
}

/// A gentle up-and-down for the Start bubble and the friend. Still for anyone who prefers less motion.
struct Bob: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var up = false

    func body(content: Content) -> some View {
        content
            .offset(y: up ? -4 : 0)
            .onAppear { if !still { withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { up = true } } }
    }
}

/// What a stop is, and the button to play it.
struct StopSheet: View {
    let node: MapNode
    let status: NodeStatus
    /// The stop itself, or a passed boss's gold test
    let onPlay: (MapNode) -> Void

    private var state: String {
        !node.playable ? "soon" : status.current ? "current" : status.passed ? "passed" : status.unlocked ? "open" : "locked"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(kindLine).topicLine()
            Text(title).font(.title2.bold()).lines(3).minimumScaleFactor(0.8)
                .fixedSize(horizontal: false, vertical: true)
            Text(detail).font(.subheadline).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if status.gold == .ready {
                Button { onPlay(unitTest(.gold, node)) } label: { Label("Take the gold test", systemImage: "crown.fill") }.buttonStyle(.main)
                Button(button) { onPlay(node) }.buttonStyle(.soft)
            } else if ["current", "passed", "open"].contains(state) {
                Button { onPlay(node) } label: { Label(button, systemImage: "play.fill") }.buttonStyle(.main)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var kindLine: String {
        switch node.kind {
        case .stage: node.unit.map(shortUnit) ?? "Stage"
        case .boss: "Boss"
        case .tower: "World tower"
        case .castle: "Final castle"
        }
    }

    private var title: String {
        switch node.kind {
        case .stage: "Stage \(node.number) · \(node.topicName ?? "")"
        case .boss: shortUnit(node.unit ?? "")
        case .tower: node.worldName
        case .castle: "Mock exam"
        }
    }

    private var detail: String {
        if let short = node.shortfall { return "Needs \(short.required) questions; the bank has \(short.available)." }
        if state == "soon" { return node.unit == nil ? "Opens once every unit before it has cards." : "Its cards are coming." }
        if state == "locked" { return "Locked. Pass the stop before it first." }
        switch node.kind {
        case .stage:
            let concept = status.progress.map { "\n\nConcept · \($0.mastery.rawValue). \($0.reason)" } ?? ""
            if status.progress?.state == .new || status.progress == nil {
                return status.skipped ? "Skipped with a test. Play it any time." : "Guess, learn, then one question."
            }
            return (status.due ? "Review due." : status.skipped ? "Skipped with a test." : status.passed ? "Passed with \(status.stars) of 3 stars." : "Not passed yet.")
                + concept
        case .boss:
            switch status.gold {
            case .won: return "This one is gold: you still knew it on a later day."
            case .ready: return "Does it still stick? 5 questions, no hints until the end. 4 right turns this unit gold."
            case .later: return "Passed. The gold test opens tomorrow, to see what stays with you."
            case nil: return "5 mixed questions from this unit. 4 right to pass."
            }
        case .tower: return "Mixed questions from the whole world. 80% to pass."
        case .castle: return "100 questions weighted like the real exam. 75% to pass."
        }
    }

    private var button: String {
        node.kind == .stage ? (status.passed && !status.skipped ? "Practise again" : "Start") : status.gold == .ready ? "Practise the boss again" : status.passed ? "Take it again" : "Take it"
    }
}
