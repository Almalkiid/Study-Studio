import SwiftUI

/// Each card kind's label, symbol and tint.
struct KindStyle {
    let label: String
    let symbol: String
    let tint: Color
    let soft: Color
    let ink: Color

    static func of(_ kind: CardKind) -> KindStyle {
        switch kind {
        case .explain: KindStyle(label: "Quick idea", symbol: "lightbulb.fill", tint: Palette.green, soft: Palette.greenSoft, ink: Palette.greenInk)
        case .myth: KindStyle(label: "Myth or fact?", symbol: "scalemass.fill", tint: Palette.orange, soft: Palette.orangeSoft, ink: Palette.orangeInk)
        case .pick: KindStyle(label: "Pick one", symbol: "scope", tint: Palette.accent, soft: Palette.blueSoft, ink: Palette.blueInk)
        case .scenario: KindStyle(label: "What would you do?", symbol: "safari.fill", tint: Palette.violet, soft: Palette.violetSoft, ink: Palette.violetInk)
        case .spot: KindStyle(label: "Spot the gap", symbol: "magnifyingglass", tint: Palette.red, soft: Palette.redSoft, ink: Palette.redInk)
        }
    }
}

/// The three landscapes of the map, in turn.
struct WorldStyle {
    let land: String
    let base: Color
    let edge: Color
    /// Small text on the ground, readable in light and dark
    let ink: Color
    let ground: Color
    let scenery: [(symbol: String, color: Color)]

    static func of(_ world: Int) -> WorldStyle {
        switch world % 3 {
        case 0:
            WorldStyle(land: "Forest", base: Color(hex: 0x3fae5a), edge: Color(hex: 0x26803d), ink: Color(light: 0x1c6b31, dark: 0x6fd884),
                       ground: Color(light: 0xeaf8e4, dark: 0x16241a), scenery: [
                        ("tree.fill", Color(hex: 0x2f9b45)),
                        ("leaf.fill", Color(hex: 0x3a9f4c)),
                        ("camera.macro", Color(hex: 0xd6342b)),
                        ("tree.fill", Color(hex: 0x1f7535)),
                       ])
        case 1:
            WorldStyle(land: "Coast", base: Color(hex: 0x1ea8c9), edge: Color(hex: 0x137a94), ink: Color(light: 0x0d6378, dark: 0x5fd3ee),
                       ground: Color(light: 0xe2f4f8, dark: 0x122329), scenery: [
                        ("sailboat.fill", Color(hex: 0x9aa8b8)),
                        ("water.waves", Color(hex: 0x5bc6e8)),
                        ("beach.umbrella.fill", Color(hex: 0xe5484d)),
                        ("fish.fill", Color(hex: 0xff9f1a)),
                       ])
        default:
            WorldStyle(land: "Highlands", base: Color(hex: 0xf08a24), edge: Color(hex: 0xb85d10), ink: Color(light: 0x9a4a0a, dark: 0xffb862),
                       ground: Color(light: 0xfbeedd, dark: 0x2a1e12), scenery: [
                        ("mountain.2.fill", Color(hex: 0xc8642a)),
                        ("sun.max.fill", Color(hex: 0xffb23d)),
                        ("balloon.fill", Color(hex: 0xff7a3d)),
                        ("cloud.fill", Color(hex: 0xc9d2dc)),
                       ])
        }
    }
}

extension View {
    /// The app's card surface.
    func cardStyle(padding: CGFloat = 18, radius: CGFloat = 22) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(Palette.edge, lineWidth: 2))
            .background(Palette.edge, in: RoundedRectangle(cornerRadius: radius, style: .continuous).offset(y: 2))
    }

    /// Small caps label above a title.
    func topicLine() -> some View {
        self.font(.caption.weight(.semibold)).textCase(.uppercase).kerning(0.5).foregroundStyle(Palette.muted)
    }

    /// A display size that still follows the text size setting.
    func heading(_ size: CGFloat) -> some View { modifier(Heading(size: size)) }

    /// A line limit that lifts at the accessibility text sizes, so nothing is cut off.
    func lines(_ most: Int) -> some View { modifier(Lines(most: most)) }
}

private struct Heading: ViewModifier {
    @ScaledMetric private var size: CGFloat
    init(size: CGFloat) { _size = ScaledMetric(wrappedValue: size, relativeTo: .largeTitle) }
    func body(content: Content) -> some View { content.font(.system(size: size, weight: .bold)) }
}

private struct Lines: ViewModifier {
    @Environment(\.dynamicTypeSize) private var type
    let most: Int
    func body(content: Content) -> some View { content.lineLimit(type.isAccessibilitySize ? nil : most) }
}

/// Side by side, or one under the other at the accessibility text sizes.
struct Row<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var type
    var alignment: VerticalAlignment = .center
    var stacked: HorizontalAlignment = .leading
    var spacing: CGFloat = 12
    @ViewBuilder var content: Content

    var body: some View {
        let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: stacked, spacing: spacing))
            : AnyLayout(HStackLayout(alignment: alignment, spacing: spacing))
        layout { content }
            .frame(maxWidth: type.isAccessibilitySize ? .infinity : nil, alignment: Alignment(horizontal: stacked, vertical: .center))
    }
}

/// The small arrow at the end of a row. It goes when the row stacks at very large text.
struct RowArrow: View {
    @Environment(\.dynamicTypeSize) private var type
    var font: Font = .caption

    var body: some View {
        if !type.isAccessibilitySize { Image(systemName: "chevron.right").font(font.weight(.bold)).foregroundStyle(.tertiary) }
    }
}

/// The big raised button. It presses down when tapped.
struct MainButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline).multilineTextAlignment(.center)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 54)
            .foregroundStyle(Palette.mainInk)
            .background(Palette.main.opacity(enabled ? 1 : 0.3), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .offset(y: configuration.isPressed ? 3 : 0)
            .background(Palette.mainEdge.opacity(enabled ? 1 : 0), in: RoundedRectangle(cornerRadius: 18, style: .continuous).offset(y: 4))
            .padding(.bottom, 4)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
    }
}

struct PlainButtonStyleSoft: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline).multilineTextAlignment(.center)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(Palette.text)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.edge, lineWidth: 2))
            .background(Palette.edge, in: RoundedRectangle(cornerRadius: 18, style: .continuous).offset(y: 2))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == MainButtonStyle { static var main: MainButtonStyle { MainButtonStyle() } }
extension ButtonStyle where Self == PlainButtonStyleSoft { static var soft: PlainButtonStyleSoft { PlainButtonStyleSoft() } }

/// A button whose label shrinks a little while pressed.
struct PressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
    }
}

let letters = Array("ABCDEFGH")
func letter(_ i: Int) -> String { i < letters.count ? String(letters[i]) : "?" }

func shortUnit(_ unit: String) -> String {
    unit.replacingOccurrences(of: #"^Study Unit (\d+): "#, with: "Unit $1 · ", options: .regularExpression)
}
