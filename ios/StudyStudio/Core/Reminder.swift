import Foundation

/// When to remind next: the chosen time on the next seven days, leaving out today once anything is answered or the
/// time has gone. Nothing comes after those, so it goes quiet for someone who stays away.
public func reminderDates(_ now: Date, minutes: Int, answeredToday: Bool, _ calendar: Calendar = .current) -> [Date] {
    let today = calendar.startOfDay(for: now)
    let dates = (0...7).compactMap { ahead in
        calendar.date(byAdding: .day, value: ahead, to: today).flatMap {
            calendar.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: $0)
        }
    }
    return Array(dates.filter { $0 > now && !(answeredToday && calendar.isDate($0, inSameDayAs: now)) }.prefix(7))
}

/// Kind words only, and nothing about what is studied: this shows on the lock screen.
let reminderTexts = [
    "One question is enough for today.", "A quiet minute for something new?", "Your next step is ready when you are.",
    "A little today is plenty.", "Got a minute? The goat has saved your place.", "Small steps still climb mountains.",
    "Pick up right where you stopped.",
]

public func reminderText(_ date: Date) -> String {
    reminderTexts[dayOf(Int(date.timeIntervalSince1970 * 1000)) % reminderTexts.count]
}
