import SwiftUI
import WebKit

/// Today's rounds as five arcs around the count.
struct GoalRing: View {
    let done: Int
    @ScaledMetric(relativeTo: .title2) private var scaled: CGFloat = 80
    private var size: CGFloat { min(scaled, 130) }

    var body: some View {
        ZStack {
            ForEach(0..<dailyGoal, id: \.self) { i in
                let slice = 1.0 / Double(dailyGoal)
                Circle()
                    .trim(from: Double(i) * slice + 0.025, to: Double(i + 1) * slice - 0.025)
                    .stroke(i < done ? Palette.glowOne : Color.white.opacity(0.14), style: StrokeStyle(lineWidth: 9, lineCap: .round))
                    .rotationEffect(.degrees(-90))
            }
            HStack(alignment: .firstTextBaseline, spacing: 1) {
                Text("\(done)").font(.system(size: size * 0.325, weight: .bold, design: .rounded))
                Text("/\(dailyGoal)").font(.system(size: size * 0.19, weight: .semibold)).foregroundStyle(.white.opacity(0.6))
            }
            .foregroundStyle(.white)
        }
        .frame(width: size, height: size)
        .animation(.spring(duration: 0.6), value: done)
        .accessibilityElement()
        .accessibilityLabel("\(done) of \(dailyGoal) questions today")
    }
}

/// Every dot is a question. Answered ones light up from the centre, in the order they were answered. A miss is a cross,
/// so it does not rely on colour.
struct Bloom: View {
    let total: Int
    let marks: [Bool]
    @State private var shown = false

    var body: some View {
        Canvas { ctx, size in
            let gap = 94 / sqrt(Double(max(total, 1)))
            let wide = min(gap, gap * 0.6 + 2) * 1.2
            let outer = gap * sqrt(Double(max(total, 1)) - 0.5) + wide // The outermost dot with its glow
            let scale = min(size.width, size.height) / (outer * 2)
            let dot = wide * scale
            let gradient = Gradient(colors: [Palette.glowOne, Palette.glowTwo])
            for i in 0..<total {
                let far = gap * sqrt(Double(i) + 0.5) * scale
                let turn = Double(i) * 2.399963 // The golden angle, which spaces the dots evenly
                let c = CGPoint(x: size.width / 2 + far * cos(turn), y: size.height / 2 + far * sin(turn))
                let rect = CGRect(x: c.x - dot / 2, y: c.y - dot / 2, width: dot, height: dot)
                let mark: Bool? = i < marks.count ? marks[i] : nil
                switch mark {
                case .some(true):
                    ctx.fill(Path(ellipseIn: rect.insetBy(dx: -dot * 0.5, dy: -dot * 0.5)), with: .color(Palette.lit.opacity(0.16)))
                    ctx.fill(Path(ellipseIn: rect), with: .color(Palette.lit))
                case .some(false):
                    let arm = rect.insetBy(dx: dot * 0.18, dy: dot * 0.18)
                    var cross = Path()
                    cross.move(to: arm.origin); cross.addLine(to: CGPoint(x: arm.maxX, y: arm.maxY))
                    cross.move(to: CGPoint(x: arm.maxX, y: arm.minY)); cross.addLine(to: CGPoint(x: arm.minX, y: arm.maxY))
                    ctx.stroke(cross, with: .color(Palette.miss), style: StrokeStyle(lineWidth: dot * 0.26, lineCap: .round))
                case .none:
                    ctx.fill(Path(ellipseIn: rect.insetBy(dx: dot * 0.08, dy: dot * 0.08)),
                             with: .radialGradient(gradient, center: CGPoint(x: size.width / 2, y: size.height / 2), startRadius: 0, endRadius: 100 * scale))
                }
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .rotationEffect(.degrees(shown ? 0 : -40))
        .scaleEffect(shown ? 1 : 0.8)
        .opacity(shown ? 1 : 0)
        .onAppear { withAnimation(.spring(duration: 1)) { shown = true } }
        .accessibilityHidden(true)
    }
}

/// The dark violet panel.
struct NightPanel<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.night)
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .foregroundStyle(.white)
            .environment(\.colorScheme, .dark)
    }
}

/// A card's drawing. It is shown the way a web page shows a picture, so it can neither run script nor load anything.
struct DrawingView: UIViewRepresentable {
    let svg: String
    /// Full screen: pinch to zoom and pan
    var zoomable = false

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        config.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: config)
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = zoomable
        view.scrollView.bouncesZoom = true
        view.scrollView.showsHorizontalScrollIndicator = false
        view.scrollView.showsVerticalScrollIndicator = false
        view.isUserInteractionEnabled = zoomable
        // Hidden until drawn, then faded in, so there is no blank flash while it loads
        view.alpha = 0
        view.navigationDelegate = context.coordinator
        return view
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    final class Coordinator: NSObject, WKNavigationDelegate {
        private var loaded: String?

        /// Loads only when the drawing changes, so a redraw of the card does not flash it
        func load(_ html: String, into view: WKWebView) {
            guard html != loaded else { return }
            loaded = html
            view.alpha = 0
            view.loadHTMLString(html, baseURL: nil)
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            UIView.animate(withDuration: 0.25) { webView.alpha = 1 }
        }
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        let encoded = Data(svg.utf8).base64EncodedString()
        let scale = zoomable ? "initial-scale=1,minimum-scale=1,maximum-scale=5,user-scalable=yes" : "initial-scale=1,user-scalable=no"
        let html = """
        <!doctype html><meta name="viewport" content="width=device-width,\(scale)">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
        <style>html,body{margin:0;height:100%;background:transparent}img{display:block;width:100%;height:100%;object-fit:contain}</style>
        <img alt="" src="data:image/svg+xml;base64,\(encoded)">
        """
        context.coordinator.load(html, into: view)
    }

    /// Width over height, from the drawing's viewBox (or its width and height). Near square when unknown.
    static func aspect(of svg: String) -> CGFloat {
        func number(_ pattern: String) -> [CGFloat] {
            guard let re = try? NSRegularExpression(pattern: pattern),
                  let m = re.firstMatch(in: svg, range: NSRange(svg.startIndex..., in: svg)),
                  let r = Range(m.range(at: 1), in: svg) else { return [] }
            return svg[r].split(whereSeparator: { $0 == " " || $0 == "," }).compactMap { Double($0) }.map { CGFloat($0) }
        }
        let box = number(#"viewBox\s*=\s*"([^"]+)""#)
        if box.count == 4, box[2] > 0, box[3] > 0 { return box[2] / box[3] }
        let w = number(#"\swidth\s*=\s*"([\d.]+)""#), h = number(#"\sheight\s*=\s*"([\d.]+)""#)
        if let w = w.first, let h = h.first, w > 0, h > 0 { return w / h }
        return 1.1
    }
}

/// A drawing on a card: as wide as the card, true to its shape, and opened full screen with a tap.
struct CardDrawing: View {
    @ViewBuilder
    private func sized(_ view: DrawingView) -> some View {
        if let height {
            view.frame(maxWidth: .infinity).frame(height: height)
        } else {
            view.aspectRatio(DrawingView.aspect(of: svg), contentMode: .fit).frame(maxWidth: .infinity)
        }
    }

    let svg: String
    /// A set height (the drawing fits inside it, true to its shape), or nil to be as wide as the card
    var height: CGFloat? = nil
    @State private var open = false

    var body: some View {
        Button { open = true } label: {
            sized(DrawingView(svg: svg))
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: "arrow.up.left.and.arrow.down.right")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Palette.muted)
                        .padding(7)
                        .background(.regularMaterial, in: Circle())
                        .padding(4)
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel("Drawing. Open full screen")
        .fullScreenCover(isPresented: $open) {
            ZStack(alignment: .topTrailing) {
                Palette.card.ignoresSafeArea()
                DrawingView(svg: svg, zoomable: true)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 56)
                CloseButton { open = false }
                    .padding(16)
            }
            .overlay(alignment: .bottom) {
                Text("Pinch to zoom").font(.footnote).foregroundStyle(Palette.muted).padding(.bottom, 18)
            }
        }
    }
}

/// Progress as one bar per item, like stories. A miss is thinner, so it does not rely on colour.
struct Segments: View {
    let count: Int
    let done: Int
    var misses: [Bool] = []

    var body: some View {
        HStack(spacing: 5) {
            ForEach(0..<count, id: \.self) { i in
                Capsule()
                    .fill(i < done ? (i < misses.count && misses[i] ? Palette.orange : Palette.main) : Palette.edge)
                    .overlay(alignment: .leading) {
                        if i == done {
                            GeometryReader { g in Capsule().fill(Palette.main.opacity(0.35)).frame(width: g.size.width * 0.35) }
                        }
                    }
                    .frame(height: i < misses.count && misses[i] ? 4 : 10)
            }
        }
        .frame(height: 10)
        .animation(.easeOut(duration: 0.3), value: done)
        .accessibilityElement()
        .accessibilityLabel("\(done) of \(count) done" + (misses.contains(true) ? ", \(misses.filter { $0 }.count) missed" : ""))
    }
}

struct ModePill: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.caption.weight(.bold)).textCase(.uppercase).kerning(0.4)
            .foregroundStyle(Palette.muted)
            .padding(.horizontal, 13).padding(.vertical, 7)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Palette.edge, lineWidth: 2))
    }
}

struct CloseButton: View {
    var label = "Close"
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "xmark")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Palette.text)
                .frame(width: 40, height: 40)
                .background(Palette.card, in: Circle())
                .overlay(Circle().strokeBorder(Palette.edge, lineWidth: 2))
        }
        .accessibilityLabel(label)
    }
}

/// A coloured line of feedback.
struct NoteView: View {
    let text: String
    var ok = true

    var body: some View {
        Text(text)
            .font(.subheadline)
            .foregroundStyle(ok ? Palette.greenInk : Palette.redInk)
            .padding(.horizontal, 14).padding(.vertical, 11)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(ok ? Palette.greenSoft : Palette.redSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

/// The friend chosen in Settings, who climbs along. Small sizes show the head and shoulders.
struct Guide: View {
    @AppStorage(Friend.key) private var saved = Friend.panda.rawValue
    var mood = Friend.Mood.smile
    var size: CGFloat = 72
    /// Another friend than the chosen one, for the choice itself
    var friend: Friend? = nil

    var body: some View {
        // The drawing is 222 wide; the close-up is the 176 around the head
        let near = size < 70
        let unit = size / 176
        Image((friend ?? Friend.of(saved)).picture(mood)).resizable()
            .frame(width: near ? 222 * unit : size, height: near ? 222 * unit : size)
            .offset(x: near ? -23 * unit : 0, y: near ? -4 * unit : 0)
            .frame(width: size, height: size, alignment: near ? .topLeading : .center)
            .clipped()
            .accessibilityHidden(true)
    }
}

/// Days studied, rest days in hand, and the way back after a longer break.
struct HabitView: View {
    let days: StudyDays
    /// On the dark panel
    var dark = false

    var body: some View {
        VStack(alignment: dark ? .leading : .center, spacing: 6) {
            Row(stacked: dark ? .leading : .center, spacing: 14) {
                Label(count(days.days, "study day"), systemImage: "calendar")
                    .foregroundStyle(dark ? Color(hex: 0xffb585) : Palette.orangeInk)
                Label("\(count(days.rests, "rest day")) left", systemImage: "moon.fill")
                    .foregroundStyle(dark ? Color(hex: 0xcfc8ff) : Palette.violetInk)
            }
            if let back = days.earnBack {
                Text("Your \(back.days) days are waiting. Answer \(count(back.left, back.left < Rest.answers ? "more question" : "question")) today to bring them back.")
                    .foregroundStyle(dark ? Color(hex: 0xffe1b8) : Palette.retryInk)
                    .multilineTextAlignment(dark ? .leading : .center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .font(.footnote.weight(.bold))
    }

    private func count(_ n: Int, _ one: String) -> String { "\(n) \(one)\(n == 1 ? "" : "s")" }
}
