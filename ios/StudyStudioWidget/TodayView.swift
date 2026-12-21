import SwiftUI
import WidgetKit

/// Today's questions, study days and rest days, at each widget size.
struct TodayView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.widgetRenderingMode) private var mode
    let day: Snapshot.Day
    var friend = Friend.panda

    static let ground = Color(light: 0xefedff, dark: 0x2c2163)

    var body: some View {
        content
            .fontDesign(.rounded)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(day.done) of \(Snapshot.goal) questions today. \(count(day.days, "study day")). \(count(day.rests, "rest day")) left.")
    }

    @ViewBuilder
    private var content: some View {
        switch family {
        case .accessoryCircular:
            ring(line: 5, off: .primary.opacity(0.25), on: .primary) {
                Text("\(day.done)").font(.system(size: 22, weight: .bold))
            }
            .padding(3)
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("\(day.done) of \(Snapshot.goal) today").font(.headline).widgetAccentable()
                Label(count(day.days, "study day"), systemImage: "calendar")
                Label(count(day.rests, "rest day"), systemImage: "moon.fill")
            }
            .font(.footnote.weight(.semibold))
            .lineLimit(1).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemMedium:
            GeometryReader { space in
                // The narrowest phones give up some drawing, never the words
                let tight = space.size.width < 300
                HStack(spacing: tight ? 8 : 10) {
                    counted.frame(width: tight ? 72 : 86)
                    VStack(alignment: .leading, spacing: 5) {
                        Text(day.done >= Snapshot.goal ? "Goal reached" : day.done == 0 ? "Ready when you are" : "\(Snapshot.goal - day.done) to go")
                            .font(.title3.weight(.bold)).foregroundStyle(Palette.text).lineLimit(2)
                        habits
                    }
                    .layoutPriority(1)
                    Spacer(minLength: 0)
                    picture.scaledToFit().frame(width: tight ? 46 : 60)
                }
                .frame(maxHeight: .infinity)
            }
            .minimumScaleFactor(0.7)
        default:
            VStack(spacing: 10) {
                counted
                habits
            }
            .minimumScaleFactor(0.7)
        }
    }

    private var counted: some View {
        ring(line: 9, off: Color(light: 0xd6d0f5, dark: 0x4a3d8f), on: Color(light: 0x5b48d9, dark: 0x8df0ff)) {
            HStack(alignment: .firstTextBaseline, spacing: 1) {
                Text("\(day.done)").font(.system(size: 28, weight: .bold)).foregroundStyle(Palette.text)
                Text("/\(Snapshot.goal)").font(.system(size: 15, weight: .semibold)).foregroundStyle(Palette.muted)
            }
        }
        .aspectRatio(1, contentMode: .fit)
    }

    /// A tinted Home Screen would fill the drawing in as one flat shape, so there it keeps its shades without colour
    @ViewBuilder
    private var picture: some View {
        let image = Image(friend.picture(day.done >= Snapshot.goal ? .happy : .smile)).resizable()
        if #available(iOS 18, *) { image.widgetAccentedRenderingMode(.desaturated) } else { image }
    }

    /// Both lines at one size: the largest that shows them whole
    private var habits: some View {
        ViewThatFits(in: .horizontal) {
            counts(.footnote)
            counts(.caption)
            counts(.caption2)
        }
    }

    private func counts(_ font: Font) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Label(count(day.days, "study day"), systemImage: "calendar").foregroundStyle(Palette.orangeInk)
            Label(count(day.rests, "rest day"), systemImage: "moon.fill").foregroundStyle(Palette.violetInk)
        }
        .font(font.weight(.bold)).lineLimit(1).minimumScaleFactor(1)
    }

    /// Five arcs, as on the app's home screen
    private func ring(line: CGFloat, off: Color, on: Color, @ViewBuilder _ inside: () -> some View) -> some View {
        ZStack {
            ForEach(0..<Snapshot.goal, id: \.self) { i in
                let slice = 1.0 / Double(Snapshot.goal)
                Circle()
                    .trim(from: Double(i) * slice + 0.03, to: Double(i + 1) * slice - 0.03)
                    // A tinted screen keeps only how solid a colour is, so what is left to do has to be faint there
                    .stroke(i < day.done ? on : mode == .fullColor ? off : .primary.opacity(0.25), style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .widgetAccentable(i < day.done)
            }
            .padding(line / 2)
            inside()
        }
    }

    private func count(_ n: Int, _ one: String) -> String { "\(n) \(one)\(n == 1 ? "" : "s")" }
}
