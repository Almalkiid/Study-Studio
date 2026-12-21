import AVFoundation
import SwiftUI

/// Reads one text at a time. The system gives speech its own audio session: other audio gets quieter while it reads and
/// comes back when it stops.
@MainActor @Observable
final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
    static let shared = Speaker()
    /// The setting that reads each new card by itself
    static let key = "readAloud"
    private(set) var text: String?
    @ObservationIgnored private let voice = AVSpeechSynthesizer()
    @ObservationIgnored private var current: AVSpeechUtterance?
    /// How many buttons for each text are on screen
    @ObservationIgnored fileprivate var shown: [String: Int] = [:]

    private override init() {
        super.init()
        voice.usesApplicationAudioSession = false
        voice.delegate = self
    }

    func read(_ text: String) {
        stop()
        let words = AVSpeechUtterance(string: text)
        // The app's words are English, whatever language the device is in
        if !AVSpeechSynthesisVoice.currentLanguageCode().hasPrefix("en") { words.voice = AVSpeechSynthesisVoice(language: "en-US") }
        current = words
        self.text = text
        voice.speak(words)
    }

    func stop() {
        guard text != nil else { return }
        text = nil
        current = nil
        voice.stopSpeaking(at: .immediate)
    }

    /// Stops when the text has left the screen. A layout that changes from one page to two swaps the button for a new one
    /// within the same moment, and that does not count.
    fileprivate func gone(_ text: String) {
        shown[text, default: 1] -= 1
        Task {
            try? await Task.sleep(for: .seconds(0.2))
            guard shown[text, default: 0] <= 0 else { return }
            shown[text] = nil
            if self.text == text { stop() }
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor in if utterance === current { text = nil; current = nil } }
    }
}

/// Reads the text aloud, or stops. Leaving the screen stops it too.
struct SpeakButton: View {
    let text: String
    let label: String

    var body: some View {
        let on = Speaker.shared.text == text
        Button { if on { Speaker.shared.stop() } else { Speaker.shared.read(text) } } label: {
            Image(systemName: on ? "stop.fill" : "speaker.wave.2.fill")
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(Palette.violetInk)
                .frame(width: 44, height: 44)
                .background(Palette.violetSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(on ? "Stop reading" : label)
        .onAppear { Speaker.shared.shown[text, default: 0] += 1 }
        .onDisappear { Speaker.shared.gone(text) }
        // A new text is a new button, so the one before counts as gone
        .id(text)
    }
}
