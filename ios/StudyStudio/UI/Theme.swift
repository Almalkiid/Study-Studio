import SwiftUI
import UIKit

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255,
                  blue: Double(hex & 0xff) / 255, opacity: opacity)
    }

    /// One colour for light mode and another for dark.
    init(light: UInt32, dark: UInt32, darkOpacity: Double = 1) {
        self.init(UIColor { traits in
            let hex = traits.userInterfaceStyle == .dark ? dark : light
            let alpha = traits.userInterfaceStyle == .dark ? darkOpacity : 1
            return UIColor(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
                           blue: CGFloat(hex & 0xff) / 255, alpha: alpha)
        })
    }
}

/// Colours follow the web app (and Flashcard Studio).
enum Palette {
    static let bg = Color(light: 0xf4f6fa, dark: 0x0d0f13)
    static let card = Color(light: 0xffffff, dark: 0x171a21)
    static let track = Color(light: 0xedf0f5, dark: 0x252a34)
    static let edge = Color(light: 0xe3e7ee, dark: 0x343944)
    static let text = Color(light: 0x0f172a, dark: 0xf1f5f9)
    static let muted = Color(light: 0x566378, dark: 0xa7b0be)
    static let main = Color(light: 0x0f172a, dark: 0xf1f5f9)
    static let mainInk = Color(light: 0xffffff, dark: 0x0a0e1a)

    static let accent = Color(light: 0x2563eb, dark: 0x2f6fed)
    static let green = Color(light: 0x1a9d55, dark: 0x3ecf8e)
    static let greenSoft = Color(light: 0xe6f6ec, dark: 0x173528)
    static let greenInk = Color(light: 0x0c6b37, dark: 0x7fe3b6)
    static let orange = Color(light: 0xf76b15, dark: 0xff8a3d)
    static let orangeSoft = Color(light: 0xfff0e5, dark: 0x3a2618)
    static let orangeInk = Color(light: 0xa64206, dark: 0xffb585)
    static let red = Color(hex: 0xe5484d)
    static let redSoft = Color(light: 0xfdecec, dark: 0x3a1f22)
    static let redInk = Color(light: 0xa3262b, dark: 0xffa3a3)
    static let violet = Color(light: 0x6d5cff, dark: 0x8b7dff)
    static let violetSoft = Color(light: 0xefedff, dark: 0x27243f)
    static let violetInk = Color(light: 0x4b3bd6, dark: 0xc4bcff)
    static let blueSoft = Color(light: 0xe8efff, dark: 0x1c2a45)
    static let blueInk = Color(light: 0x1d4ed8, dark: 0x9cc0ff)

    /// The dark panel behind the goal ring and results
    static let night = Color(hex: 0x0a0e1a)
    static let glowOne = Color(hex: 0x8df0ff)
    static let glowTwo = Color(hex: 0x4a6bff)
    static let lit = Color(hex: 0xd8fbff)
    static let miss = Color(hex: 0xff9d5c)
}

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
    let top: Color
    let edge: Color
    let ground: Color
    let scenery: [(symbol: String, colors: [Color])]

    static func of(_ world: Int) -> WorldStyle {
        switch world % 3 {
        case 0:
            WorldStyle(land: "Forest", base: Color(hex: 0x3fae5a), top: Color(hex: 0x6fd884), edge: Color(hex: 0x26803d),
                       ground: Color(light: 0xeaf8e4, dark: 0x16241a), scenery: [
                        ("tree.fill", [Color(hex: 0x7ee07a), Color(hex: 0x2f9b45)]),
                        ("leaf.fill", [Color(hex: 0x8be08a), Color(hex: 0x3a9f4c)]),
                        ("camera.macro", [Color(hex: 0xff8a7a), Color(hex: 0xd6342b)]),
                        ("tree.fill", [Color(hex: 0x4fbf63), Color(hex: 0x1f7535)]),
                       ])
        case 1:
            WorldStyle(land: "Coast", base: Color(hex: 0x1ea8c9), top: Color(hex: 0x5fd3ee), edge: Color(hex: 0x137a94),
                       ground: Color(light: 0xe2f4f8, dark: 0x122329), scenery: [
                        ("sailboat.fill", [Color(hex: 0xf4f6fa), Color(hex: 0x9aa8b8)]),
                        ("water.waves", [Color(hex: 0x9adff2), Color(hex: 0x5bc6e8)]),
                        ("beach.umbrella.fill", [Color(hex: 0xff6b8a), Color(hex: 0xe5484d)]),
                        ("fish.fill", [Color(hex: 0xffd34d), Color(hex: 0xff9f1a)]),
                       ])
        default:
            WorldStyle(land: "Highlands", base: Color(hex: 0xf08a24), top: Color(hex: 0xffb862), edge: Color(hex: 0xb85d10),
                       ground: Color(light: 0xfbeedd, dark: 0x2a1e12), scenery: [
                        ("mountain.2.fill", [Color(hex: 0xffb26b), Color(hex: 0xc8642a)]),
                        ("sun.max.fill", [Color(hex: 0xfff1a8), Color(hex: 0xffb23d)]),
                        ("balloon.fill", [Color(hex: 0xffd36b), Color(hex: 0xff7a3d)]),
                        ("cloud.fill", [Color(hex: 0xffffff), Color(hex: 0xc9d2dc)]),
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
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(.primary.opacity(0.06)))
            .shadow(color: .black.opacity(0.06), radius: 12, y: 6)
    }

    /// Small caps label above a title.
    func topicLine() -> some View {
        self.font(.caption.weight(.semibold)).textCase(.uppercase).kerning(0.5).foregroundStyle(Palette.muted)
    }
}

/// The big black (white in dark mode) button.
struct MainButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 54)
            .foregroundStyle(Palette.mainInk)
            .background(Palette.main.opacity(enabled ? 1 : 0.3), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
    }
}

struct PlainButtonStyleSoft: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(Palette.text)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Palette.edge, lineWidth: 1.5))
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
