import Foundation

extension Calendar {
    /// Every day count uses this: the learner's time zone as it is now, but always the Gregorian calendar. Day numbers from the
    /// device's own calendar would be wrong where that is Islamic, Japanese or Buddhist.
    public static var study: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        return calendar
    }
}

/// What the Home Screen widget shows: today and the next seven days, worked out ahead so it turns over at midnight
/// without the app. Counts only, never a topic or card text.
public struct Snapshot: Codable, Equatable, Sendable {
    public struct Day: Codable, Equatable, Sendable {
        /// Year, month and day, so midnight is right after a change of time zone
        public var date: DateComponents
        public var done: Int
        public var days: Int
        public var rests: Int

        public var start: Date { Calendar.study.date(from: date) ?? .distantPast }
    }

    public static let group = "group.app.quantumbyte.StudyStudio"
    public static let key = "snapshot", kind = "StudyStudioWidget"
    public static let goal = 5
    /// Before the app has written anything
    public static let empty = Day(date: DateComponents(), done: 0, days: 0, rests: 2)

    public var days: [Day]
    /// The chosen friend. A snapshot from before there was a choice has none.
    public var friend: String?

    /// The day that holds this moment. After the last one the counts stay as they are: three missed days clear them.
    public func day(at now: Date) -> Day { days.last { $0.start <= now } ?? days.first ?? Self.empty }

    public static func read(_ store: UserDefaults? = UserDefaults(suiteName: group)) -> Snapshot? {
        store?.data(forKey: key).flatMap { try? JSONDecoder().decode(Snapshot.self, from: $0) }
    }
}
