import SwiftUI
import WidgetKit

struct DayEntry: TimelineEntry {
    var date: Date
    var day: Snapshot.Day
    var friend = Friend.panda
}

/// One entry for now and one for each midnight the app has worked out ahead.
struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry { DayEntry(date: .now, day: Snapshot.empty) }

    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        let saved = Snapshot.read()
        completion(DayEntry(date: .now, day: saved?.day(at: .now) ?? Snapshot.empty, friend: Friend.of(saved?.friend)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let saved = Snapshot.read() ?? Snapshot(days: [])
        let dates = [Date.now] + saved.days.map(\.start).filter { $0 > .now }
        // The counts no longer change after the last midnight, and the app asks for a new timeline when it writes
        completion(Timeline(entries: dates.map { DayEntry(date: $0, day: saved.day(at: $0), friend: Friend.of(saved.friend)) }, policy: .never))
    }
}

@main
struct StudyStudioWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: Snapshot.kind, provider: DayProvider()) { entry in
            TodayView(day: entry.day, friend: entry.friend)
                .containerBackground(TodayView.ground, for: .widget)
        }
        .configurationDisplayName("Today")
        .description("Today’s questions, study days and rest days.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}
