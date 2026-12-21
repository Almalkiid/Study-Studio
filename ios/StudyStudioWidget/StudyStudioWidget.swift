import SwiftUI
import WidgetKit

struct DayEntry: TimelineEntry {
    var date: Date
    var day: Snapshot.Day
}

/// One entry for now and one for each midnight the app has worked out ahead.
struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry { DayEntry(date: .now, day: Snapshot.empty) }

    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        completion(DayEntry(date: .now, day: Snapshot.read()?.day(at: .now) ?? Snapshot.empty))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let saved = Snapshot.read() ?? Snapshot(days: [])
        let dates = [Date.now] + saved.days.map(\.start).filter { $0 > .now }
        // The counts no longer change after the last midnight, and the app asks for a new timeline when it writes
        completion(Timeline(entries: dates.map { DayEntry(date: $0, day: saved.day(at: $0)) }, policy: .never))
    }
}

@main
struct StudyStudioWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: Snapshot.kind, provider: DayProvider()) { entry in
            TodayView(day: entry.day)
                .containerBackground(TodayView.ground, for: .widget)
        }
        .configurationDisplayName("Today")
        .description("Today’s questions, study days and rest days.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}
