import SwiftUI
import UIKit

/// Choices for this device only. They are never part of the study record.
struct SettingsPanel: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    @Environment(\.openURL) private var openURL
    @AppStorage(Reminders.key) private var reminder = false
    @AppStorage(Reminders.timeKey) private var minutes = Reminders.usual
    @AppStorage(Sounds.key) private var sounds = false
    @AppStorage(Speaker.key) private var read = false
    /// Notifications are turned off for the app
    @State private var blocked = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 12) {
                toggle("Daily reminder", "One kind note a day, only from this device. It skips days you have already studied and goes quiet after a week away.", $reminder)
                if reminder {
                    DatePicker("Time", selection: time, displayedComponents: .hourAndMinute).font(.body.weight(.semibold))
                    if blocked {
                        NoteView(text: "Notifications are turned off for Study Studio, so the reminder cannot show.", ok: false)
                        Button("Open Settings") {
                            if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) }
                        }
                        .buttonStyle(.soft)
                    }
                }
            }
            .cardStyle()
            toggle("Sounds", "Soft notes for right, wrong and a finished goal. The silent switch turns them off.", $sounds).cardStyle()
            toggle("Read cards aloud", "Reads each new card. The speaker button works either way.", $read).cardStyle()
        }
        .tint(Palette.main)
        .onChange(of: reminder) { _, on in
            model.share()
            guard on else { return }
            Task {
                await Reminders.ask()
                blocked = await Reminders.blocked()
                model.share()
            }
        }
        .onChange(of: minutes) { model.share() }
        .onChange(of: sounds) { Sounds.play(.right) }
        // Checked again after a visit to Settings
        .task(id: phase) { if reminder { blocked = await Reminders.blocked() } }
    }

    private var time: Binding<Date> {
        Binding {
            Calendar.current.date(bySettingHour: minutes / 60, minute: minutes % 60, second: 0, of: .now) ?? .now
        } set: {
            let at = Calendar.current.dateComponents([.hour, .minute], from: $0)
            minutes = at.hour! * 60 + at.minute!
        }
    }

    private func toggle(_ title: String, _ hint: String, _ on: Binding<Bool>) -> some View {
        Toggle(isOn: on) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body.weight(.semibold)).foregroundStyle(Palette.text)
                Text(hint).font(.footnote).foregroundStyle(Palette.muted)
            }
        }
    }
}

struct SettingsSheet: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView { SettingsPanel().padding(20) }
                .background(Palette.bg)
                .navigationTitle("Settings")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
    }
}
