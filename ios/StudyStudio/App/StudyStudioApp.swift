import SwiftUI

@main
struct StudyStudioApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            HomeView()
                .fontDesign(.rounded)
                .environment(model)
                // Pick up changes another device or Obsidian synced while the app was away
                .onChange(of: phase) { _, now in if now == .active { model.wake() } else if now == .background { Speaker.shared.stop() } }
                .onReceive(NotificationCenter.default.publisher(for: .NSCalendarDayChanged).receive(on: DispatchQueue.main)) { _ in model.wake() }
        }
    }
}
