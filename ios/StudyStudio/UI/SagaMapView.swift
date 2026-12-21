import SwiftUI

/// The path, climbing from the bottom: World 1 at the bottom, the castle at the top.
struct SagaMapView: View {
    @Environment(AppModel.self) private var model
    let proxy: ScrollViewProxy
    /// On two pages the stop's details go on the right page instead of a sheet across the fold
    var onPick: ((MapNode) -> Void)? = nil
    @State private var selected: MapNode?

    private static let shift: [CGFloat] = [0, 1, 2, 1, 0, -1, -2, -1]

    var body: some View {
        let nodes = model.nodes
        let status = statusOf(nodes, model.study, model.now)
        let worlds = nodes.map(\.world).uniqued()
        let current = nodes.first { status[$0.id]?.current == true }
        VStack(spacing: 16) {
            ForEach(worlds.reversed(), id: \.self) { w in
                world(w, nodes.filter { $0.world == w }, status)
            }
            if current == nil {
                Text("You've cleared every stop that has cards. The next units' cards are on the way. Stages that glow are due for review.")
                    .font(.subheadline).foregroundStyle(Palette.muted).multilineTextAlignment(.center)
                    .padding(.horizontal)
            }
        }
        .onAppear {
            guard let current else { return }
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
            StopSheet(node: node, status: status[node.id] ?? NodeStatus()) {
                selected = nil
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { model.play(node) }
            }
            .presentationDetents([.height(300), .medium])
            .presentationDragIndicator(.visible)
            .presentationCornerRadius(30)
        }
    }

    private func world(_ w: Int, _ own: [MapNode], _ status: [String: NodeStatus]) -> some View {
        let style = WorldStyle.of(w)
        let passed = own.filter { $0.playable && status[$0.id]?.passed == true }.count
        let stars = own.reduce(0) { $0 + (status[$1.id]?.stars ?? 0) }
        let indexed = Array(own.enumerated())
        return VStack(spacing: 0) {
            // Climbing: the last stop of the world sits at the top, under nothing but the world above
            ForEach(indexed.reversed(), id: \.element.id) { i, n in
                stop(n, i, w, own, status, style)
            }
            banner(w, own[0].worldName, passed: passed, of: own.count, stars: stars, style: style)
                .padding(.top, 8)
        }
        .padding(.horizontal, 12).padding(.top, 20).padding(.bottom, 12)
        .background {
            ZStack {
                LinearGradient(colors: [style.ground, Palette.card], startPoint: .top, endPoint: .bottom)
                RadialGradient(colors: [style.base.opacity(0.22), .clear], center: .bottom, startRadius: 0, endRadius: 420)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 32, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 32, style: .continuous).strokeBorder(.primary.opacity(0.06)))
        .shadow(color: .black.opacity(0.06), radius: 12, y: 6)
    }

    private func banner(_ w: Int, _ name: String, passed: Int, of total: Int, stars: Int, style: WorldStyle) -> some View {
        HStack(spacing: 12) {
            Image(systemName: "building.columns.fill")
                .font(.title3)
                .frame(width: 44, height: 44)
                .background(.white.opacity(0.2), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("World \(w + 1) · \(style.land)").font(.caption.weight(.semibold)).textCase(.uppercase).opacity(0.8)
                Text(name).font(.headline).lineLimit(2)
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 2) {
                Text("\(passed)/\(total)").font(.subheadline.weight(.heavy))
                Label("\(stars)", systemImage: "star.fill").font(.caption.weight(.bold)).foregroundStyle(Color(hex: 0xfff3b0))
            }
        }
        .foregroundStyle(.white)
        .padding(14)
        .background(style.base, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .background(style.edge, in: RoundedRectangle(cornerRadius: 22, style: .continuous).offset(y: 5))
        .padding(.bottom, 5)
    }

    @ViewBuilder
    private func stop(_ n: MapNode, _ i: Int, _ w: Int, _ own: [MapNode], _ status: [String: NodeStatus], _ style: WorldStyle) -> some View {
        let st = status[n.id] ?? NodeStatus()
        let shift = Self.shift[i % Self.shift.count]
        let sceneryLeft = shift > 0 || (shift == 0 && i % 16 < 8)
        let firstOfUnit = n.unit != nil && (i == 0 || own[i - 1].unit != n.unit)
        VStack(spacing: 0) {
            if n.kind == .castle { areaLine("The final exam", style) }
            ZStack {
                HStack {
                    if !sceneryLeft { Spacer() }
                    Scenery(style: style, index: i)
                    if sceneryLeft { Spacer() }
                }
                .padding(.horizontal, 8)
                VStack(spacing: 6) {
                    if st.current {
                        Text(n.kind == .stage ? "START" : "TAKE IT")
                            .font(.caption.weight(.heavy))
                            .foregroundStyle(style.edge)
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(.white, in: Capsule())
                            .shadow(color: .black.opacity(0.12), radius: 4, y: 2)
                            .modifier(Bob())
                    }
                    NodeButton(node: n, status: st, style: style) {
                        if let onPick { onPick(n) } else { selected = n }
                    }
                    if n.kind == .stage && st.passed {
                        HStack(spacing: 2) {
                            ForEach(1...3, id: \.self) { k in
                                Image(systemName: "star.fill")
                                    .font(.system(size: 13))
                                    .foregroundStyle(k <= st.stars ? Color(hex: 0xffc61a) : Palette.edge)
                            }
                        }
                    }
                }
                .offset(x: shift * 46)
            }
            .frame(minHeight: 118)
            .id(n.id)
            if firstOfUnit, let unit = n.unit { areaLine(shortUnit(unit), style) }
        }
    }

    private func areaLine(_ text: String, _ style: WorldStyle) -> some View {
        HStack(spacing: 10) {
            Capsule().fill(style.base.opacity(0.3)).frame(minWidth: 12, maxHeight: 2)
            Text(text).font(.caption.weight(.heavy)).textCase(.uppercase).kerning(0.4)
                .foregroundStyle(style.edge).lineLimit(2).multilineTextAlignment(.center)
                .minimumScaleFactor(0.8).layoutPriority(1)
            Capsule().fill(style.base.opacity(0.3)).frame(minWidth: 12, maxHeight: 2)
        }
        .padding(.vertical, 10)
    }
}

/// A raised round stop that presses down when tapped.
struct NodeButton: View {
    let node: MapNode
    let status: NodeStatus
    let style: WorldStyle
    let action: () -> Void
    @State private var glow = false

    private var state: String {
        !node.playable ? "soon" : status.current ? "current" : status.passed ? "passed" : status.unlocked ? "open" : "locked"
    }

    private var colors: (top: Color, base: Color, edge: Color) {
        if state == "soon" || state == "locked" { return (top: Color(hex: 0xeef0f3), base: Color(hex: 0xd3d8df), edge: Color(hex: 0xa9b1bc)) }
        if state == "passed" { return (top: Color(hex: 0xffe27a), base: Color(hex: 0xf5b400), edge: Color(hex: 0xb07800)) }
        if node.kind == .castle { return (top: Color(hex: 0xffe27a), base: Color(hex: 0xf5a500), edge: Color(hex: 0xb06a00)) }
        return (top: style.top, base: style.base, edge: style.edge)
    }

    private var symbol: String {
        if state == "soon" || state == "locked" { return node.kind == .stage ? "lock.fill" : node.kind == .castle ? "crown.fill" : "lock.fill" }
        switch node.kind {
        case .castle: return "crown.fill"
        case .boss: return "shield.lefthalf.filled"
        case .tower: return "building.columns.fill"
        case .stage: return status.due || status.needsReview ? "arrow.triangle.2.circlepath" : "star.fill"
        }
    }

    private var size: CGFloat { node.kind == .stage ? 72 : node.kind == .castle ? 96 : 84 }

    private var title: String {
        switch node.kind {
        case .boss: "Boss · \(shortUnit(node.unit ?? "").components(separatedBy: " · ")[0])"
        case .tower: "World tower · \(node.worldName)"
        case .castle: "Final castle · Mock exam"
        case .stage: "Stage \(node.number) · \(node.topicName ?? "")"
        }
    }

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(colors.edge).offset(y: 8)
                Circle()
                    .fill(RadialGradient(colors: [colors.top, colors.base], center: UnitPoint(x: 0.38, y: 0.28), startRadius: 0, endRadius: size * 0.62))
                    .overlay(Circle().strokeBorder(.white.opacity(0.35), lineWidth: 2).blendMode(.overlay))
                Image(systemName: symbol)
                    .font(.system(size: size * 0.36, weight: .bold))
                    .foregroundStyle(state == "soon" || state == "locked" ? Color(hex: 0x9aa3ae) : .white)
                    .shadow(color: .black.opacity(0.15), radius: 1, y: 1)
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
            guard status.current || status.due else { return }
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

/// A gentle up-and-down for the Start bubble.
struct Bob: ViewModifier {
    @State private var up = false

    func body(content: Content) -> some View {
        content
            .offset(y: up ? -4 : 0)
            .onAppear { withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { up = true } }
    }
}

/// A piece of the landscape beside the path.
struct Scenery: View {
    let style: WorldStyle
    let index: Int

    var body: some View {
        let piece = style.scenery[index % style.scenery.count]
        Image(systemName: piece.symbol)
            .font(.system(size: index % 3 == 0 ? 40 : 30))
            .foregroundStyle(LinearGradient(colors: piece.colors, startPoint: .topLeading, endPoint: .bottomTrailing))
            .shadow(color: .black.opacity(0.12), radius: 2, y: 3)
            .opacity(0.9)
            .accessibilityHidden(true)
    }
}

/// What a stop is, and the button to play it.
struct StopSheet: View {
    let node: MapNode
    let status: NodeStatus
    let onPlay: () -> Void

    private var state: String {
        !node.playable ? "soon" : status.current ? "current" : status.passed ? "passed" : status.unlocked ? "open" : "locked"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(kindLine).topicLine()
            Text(title).font(.title2.bold()).lineLimit(3).minimumScaleFactor(0.8)
                .fixedSize(horizontal: false, vertical: true)
            Text(detail).font(.subheadline).foregroundStyle(Palette.muted)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if ["current", "passed", "open"].contains(state) {
                Button(action: onPlay) {
                    Label(button, systemImage: "play.fill")
                }
                .buttonStyle(.main)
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
            if status.progress?.state == .new || status.progress == nil { return "Guess, learn, then one exam question." }
            return (status.due ? "Review due." : status.passed ? "Passed with \(status.stars) of 3 stars." : "Not passed yet.")
                + concept
        case .boss: return "5 mixed questions from this unit. 4 right to pass."
        case .tower: return "Mixed questions from the whole world. 80% to pass."
        case .castle: return "100 questions weighted like the real exam. 75% to pass."
        }
    }

    private var button: String {
        node.kind == .stage ? (status.passed ? "Practise again" : "Start") : status.passed ? "Take it again" : "Take it"
    }
}
