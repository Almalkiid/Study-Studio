import SwiftUI

// What lies behind the map's stops. The web app draws the same shapes in src/ui/trail.tsx and scenery.tsx.

/// Where each stop's coin is, so the path runs through the real places at any text size.
struct StopCentres: PreferenceKey {
    static let defaultValue: [Anchor<CGPoint>] = []
    static func reduce(value: inout [Anchor<CGPoint>], nextValue: () -> [Anchor<CGPoint>]) { value += nextValue() }
}

/// The path that joins the stops of one world, from its banner up to the world above.
struct Trail: View {
    let stops: [CGPoint]
    let size: CGSize
    /// The top world's path ends at its last stop
    let last: Bool
    let style: WorldStyle

    var body: some View {
        let road = path
        ZStack {
            road.stroke(style.bank.opacity(0.55), style: StrokeStyle(lineWidth: 42, lineCap: .round)).offset(y: 5)
            road.stroke(style.trail, style: StrokeStyle(lineWidth: 36, lineCap: .round))
            road.stroke(style.dots, style: StrokeStyle(lineWidth: 4, lineCap: .round, dash: [2, 16]))
        }
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }

    private var path: Path {
        let ends = last ? [] : [CGPoint(x: size.width / 2, y: -60)]
        let points = [CGPoint(x: size.width / 2, y: size.height + 30)] + stops.sorted { $0.y > $1.y } + ends
        return Path { p in
            p.move(to: points[0])
            for (from, to) in zip(points, points.dropFirst()) {
                let mid = (from.y + to.y) / 2
                p.addCurve(to: to, control1: CGPoint(x: from.x, y: mid), control2: CGPoint(x: to.x, y: mid))
            }
        }
    }
}

/// Sky, mountains and rolling hills behind a world, in that world's colours.
struct Land: View {
    let style: WorldStyle
    private static let tile: CGFloat = 420

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .top) {
                style.ground
                LinearGradient(colors: [style.sky, style.ground], startPoint: .top, endPoint: .bottom).frame(height: 230)
                VStack(spacing: 0) {
                    ForEach(0..<max(Int(((geo.size.height - 150) / Self.tile).rounded(.up)), 1), id: \.self) { _ in hills }
                }
                .padding(.top, 150)
                ZStack {
                    Peaks(part: .peaks).fill(style.peak.opacity(0.75))
                    Peaks(part: .snow).fill(Color(light: 0xffffff, dark: 0xffffff, darkOpacity: 0.24).opacity(0.9))
                }
                .frame(height: 190)
                .mask(LinearGradient(stops: [.init(color: .black, location: 0.6), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom))
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
        }
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }

    private var hills: some View {
        ZStack {
            Hills(near: false).fill(fade(from: 27, to: 240))
            Hills(near: true).fill(fade(from: 215, to: 420))
        }
        .frame(height: Self.tile)
    }

    private func fade(from: CGFloat, to: CGFloat) -> LinearGradient {
        LinearGradient(colors: [style.hill, style.hill.opacity(0)], startPoint: UnitPoint(x: 0.5, y: from / Self.tile), endPoint: UnitPoint(x: 0.5, y: to / Self.tile))
    }
}

/// One line of hills, repeated every 560 points.
private struct Hills: Shape {
    let near: Bool

    func path(in rect: CGRect) -> Path {
        Path { p in
            for x in stride(from: 0, to: rect.width, by: 560) {
                func at(_ dx: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x + dx, y: y) }
                if near {
                    p.move(to: at(0, 250))
                    p.addCurve(to: at(300, 220), control1: at(120, 290), control2: at(200, 210))
                    p.addCurve(to: at(560, 250), control1: at(400, 230), control2: at(480, 280))
                    p.addLine(to: at(560, 420)); p.addLine(to: at(0, 420))
                } else {
                    p.move(to: at(0, 60))
                    p.addCurve(to: at(280, 50), control1: at(90, 0), control2: at(180, 20))
                    p.addCurve(to: at(560, 60), control1: at(380, 80), control2: at(470, 80))
                    p.addLine(to: at(560, 240)); p.addLine(to: at(0, 240))
                }
                p.closeSubpath()
            }
        }
    }
}

/// Mountains, or the snow on them with the clouds above. Drawn 520 by 190 and grown to fill the width.
private struct Peaks: Shape {
    enum Part { case peaks, snow }
    let part: Part

    func path(in rect: CGRect) -> Path {
        let path = Path { p in
            func shape(_ points: [(CGFloat, CGFloat)]) { p.addLines(points.map { CGPoint(x: $0.0, y: $0.1) }); p.closeSubpath() }
            func cloud(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat) { p.addEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)) }
            switch part {
            case .peaks:
                shape([(0, 190), (0, 128), (70, 66), (128, 122), (212, 30), (304, 126), (364, 74), (442, 140), (520, 94), (520, 190)])
            case .snow:
                shape([(212, 30), (239, 58), (223, 53), (212, 64), (201, 53), (188, 58)])
                shape([(70, 66), (88, 83), (77, 81), (69, 88), (60, 80), (52, 83)])
                cloud(387, 53, 16); cloud(418, 53, 19)
                p.addRoundedRect(in: CGRect(x: 358, y: 52, width: 91, height: 25), cornerSize: CGSize(width: 12, height: 12))
                cloud(122, 43, 11); cloud(143, 44, 13)
                p.addRoundedRect(in: CGRect(x: 103, y: 42, width: 62, height: 18), cornerSize: CGSize(width: 9, height: 9))
            }
        }
        let scale = max(rect.width / 520, rect.height / 190)
        return path.applying(CGAffineTransform(translationX: rect.midX - 260 * scale, y: rect.maxY - 190 * scale).scaledBy(x: scale, y: scale))
    }
}

/// A shaded drawing beside the path, picked in turn so neighbours differ.
struct Scenery: View {
    let style: WorldStyle
    let index: Int
    var size: CGFloat = 88

    var body: some View {
        Image("scenery-\(style.scenery[index % style.scenery.count])").resizable()
            .frame(width: size, height: size)
            .accessibilityHidden(true)
            .allowsHitTesting(false)
    }
}

/// The raised, shaded face of a stop. The shine stays near the top, so the symbol sits on the plain colour.
struct Coin<S: InsettableShape>: View {
    let shape: S
    let colors: (top: Color, base: Color, edge: Color)
    let size: CGSize

    var body: some View {
        ZStack {
            shape.fill(colors.edge).offset(y: 8).shadow(color: .black.opacity(0.16), radius: 5, y: 7)
            shape.fill(RadialGradient(colors: [colors.top, colors.base], center: UnitPoint(x: 0.3, y: 0.14), startRadius: 0, endRadius: size.width * 0.35))
            shape.strokeBorder(colors.base, lineWidth: 5)
            shape.inset(by: 5).strokeBorder(.white.opacity(0.3), lineWidth: 2)
            Ellipse().fill(.white.opacity(0.5))
                .frame(width: size.width * 0.26, height: size.height * 0.13)
                .rotationEffect(.degrees(-16))
                .offset(x: -size.width * 0.15, y: -size.height * 0.315)
        }
        .frame(width: size.width, height: size.height)
    }
}

extension View {
    /// A plain background for words that sit on the path
    func onPath() -> some View {
        padding(.horizontal, 9).padding(.vertical, 3).background(Palette.card, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}
