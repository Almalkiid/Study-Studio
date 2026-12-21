import UserNotifications
import UIKit

/// One kind note a day from this device alone. Nothing is sent anywhere.
@MainActor
enum Reminders {
    static let key = "reminder", timeKey = "reminderMinutes"
    /// 7 in the evening, in minutes after midnight
    static let usual = 19 * 60

    /// Replaces the next seven notes, or takes them away when the reminder is off.
    static func refresh(answeredToday: Bool) {
        let center = UNUserNotificationCenter.current(), store = UserDefaults.standard
        let ids = (0..<7).map { "reminder-\($0)" }
        center.removeDeliveredNotifications(withIdentifiers: ids)
        guard store.bool(forKey: key) else { return center.removePendingNotificationRequests(withIdentifiers: ids) }
        let minutes = store.object(forKey: timeKey) == nil ? usual : store.integer(forKey: timeKey)
        for (id, date) in zip(ids, reminderDates(.now, minutes: minutes, answeredToday: answeredToday)) {
            let content = UNMutableNotificationContent()
            content.title = "Study Studio"
            content.body = reminderText(date)
            content.sound = .default
            let when = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: date)
            center.add(UNNotificationRequest(identifier: id, content: content,
                                             trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false)))
        }
    }

    /// Asks the first time only; after that the system keeps the answer.
    static func ask() async { _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) }

    static func blocked() async -> Bool {
        await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .denied
    }
}
