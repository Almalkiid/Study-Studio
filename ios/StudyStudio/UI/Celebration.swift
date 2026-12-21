import SwiftUI

/// The friend jumps under falling confetti. Still for anyone who prefers less motion.
struct Celebration: View {
    @Environment(\.accessibilityReduceMotion) private var still
    var size: CGFloat = 112
    /// Kept by the result screen, so a fold, which builds the page again, is not a new win
    @Binding var seen: Bool
    @State private var started: Date?
    @State private var over = false

    private struct Hop { var y = 0.0, wide = 1.0, tall = 1.0 }
    private static let fall = 2.4
    private static let colors: [UInt32] = [0xf5b400, 0xa99cff, 0xff7a45, 0x3ecf8e, 0x8df0ff]

    var body: some View {
        ZStack(alignment: .bottom) {
            TimelineView(.animation(paused: still || over)) { time in
                Canvas { ctx, area in
                    confetti(ctx, area, still ? 0.5 : started.map { time.date.timeIntervalSince($0) / Self.fall } ?? 0)
                }
            }
            Guide(mood: .happy, size: size)
                .keyframeAnimator(initialValue: Hop(), trigger: started) { friend, hop in
                    friend.scaleEffect(x: hop.wide, y: hop.tall, anchor: .bottom).offset(y: hop.y)
                } keyframes: { _ in
                    KeyframeTrack(\.y) {
                        LinearKeyframe(0, duration: 0.15)
                        CubicKeyframe(-34, duration: 0.25); CubicKeyframe(0, duration: 0.25)
                        CubicKeyframe(-20, duration: 0.2); CubicKeyframe(0, duration: 0.2)
                    }
                    KeyframeTrack(\.wide) {
                        CubicKeyframe(1.08, duration: 0.15); CubicKeyframe(0.97, duration: 0.25)
                        CubicKeyframe(1.06, duration: 0.25); CubicKeyframe(1, duration: 0.4)
                    }
                    KeyframeTrack(\.tall) {
                        CubicKeyframe(0.88, duration: 0.15); CubicKeyframe(1.05, duration: 0.25)
                        CubicKeyframe(0.93, duration: 0.25); CubicKeyframe(1, duration: 0.4)
                    }
                }
        }
        .frame(maxWidth: .infinity)
        .frame(height: size + 40)
        .accessibilityHidden(true)
        .onAppear {
            guard !seen else { return }
            seen = true
            Haptics.cheer()
            if !still { started = .now }
        }
        .task {
            try? await Task.sleep(for: .seconds(Self.fall + 0.2))
            over = true
        }
    }

    /// Pieces fall at their own pace and fade near the end. Part is 0 at the start and 1 when the last one is gone.
    private func confetti(_ ctx: GraphicsContext, _ area: CGSize, _ part: Double) {
        for i in 0..<28 {
            let own = still ? part : (part - Double(i * 7 % 10) / 25) / 0.62
            guard own > 0, own < 1 else { continue }
            let y = still ? Double(i * 29 % 100) / 100 : own * 1.1 - 0.1
            var piece = ctx
            piece.opacity = min(1, (1 - own) * 3)
            piece.translateBy(x: area.width * Double((i * 41 + 7) % 100) / 100 + sin(own * 7 + Double(i)) * 6, y: area.height * y)
            piece.rotate(by: .degrees(Double(i * 67) + own * 400))
            let shape = i % 3 == 0 ? Path(ellipseIn: CGRect(x: -4, y: -4, width: 8, height: 8))
                : Path(roundedRect: CGRect(x: -4, y: -6, width: 8, height: 12), cornerRadius: 2.5)
            piece.fill(shape, with: .color(Color(hex: Self.colors[i % Self.colors.count])))
        }
    }
}
