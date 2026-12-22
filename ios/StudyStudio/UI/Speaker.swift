import AVFoundation
import CryptoKit
import SwiftUI

/// Reads one text at a time: its recording when the course came with one, else the device's voice. The system gives speech its own audio session: other audio gets quieter while it reads and
/// comes back when it stops.
@MainActor @Observable
final class Speaker: NSObject, AVSpeechSynthesizerDelegate, AVAudioPlayerDelegate {
    static let shared = Speaker()
    /// The setting that reads each new card by itself
    static let key = "readAloud"
    private(set) var text: String?
    @ObservationIgnored private let voice = AVSpeechSynthesizer()
    @ObservationIgnored private var current: AVSpeechUtterance?
    @ObservationIgnored private var player: AVAudioPlayer?
    /// How many buttons for each text are on screen
    @ObservationIgnored fileprivate var shown: [String: Int] = [:]

    private override init() {
        super.init()
        voice.usesApplicationAudioSession = false
        voice.delegate = self
        // A phone call or another app taking the sound ends a recording
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { if Speaker.shared.player != nil { Speaker.shared.stop() } }
        }
    }

    /// A text's recording is named by the text itself, so a card that changes goes back to the device's voice.
    private static func recording(_ text: String) -> URL {
        let name = SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined().prefix(20)
        return StudyFolder.recordings.appendingPathComponent("\(name).m4a")
    }

    /// Plays the text's recording, if there is one. Other audio gets quieter meanwhile, as with the device's voice.
    private func play(_ text: String) -> Bool {
        guard let next = try? AVAudioPlayer(contentsOf: Self.recording(text)) else { return false }
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .spokenAudio, options: .duckOthers)
        next.delegate = self
        guard next.play() else { return false }
        player = next
        return true
    }

    func read(_ text: String) {
        stop()
        if play(text) { self.text = text; return }
        let words = AVSpeechUtterance(string: text)
        words.voice = Self.bestVoice()
        current = words
        self.text = text
        voice.speak(words)
    }

    /// The most natural English voice downloaded on the device, in the device's own kind of English when there is a choice.
    /// With none downloaded, the system's usual one. The app's words are English, whatever language the device is in.
    private static func bestVoice() -> AVSpeechSynthesisVoice? {
        let device = AVSpeechSynthesisVoice.currentLanguageCode()
        let home = device.hasPrefix("en") ? device : "en-US"
        let rank = { (v: AVSpeechSynthesisVoice) in (v.quality.rawValue, v.language == home ? 1 : 0) }
        return AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language.hasPrefix("en") && $0.quality != .default && $0.voiceTraits.isEmpty }
            .max { rank($0) < rank($1) } ?? AVSpeechSynthesisVoice(language: home)
    }

    func stop() {
        guard text != nil else { return }
        text = nil
        current = nil
        voice.stopSpeaking(at: .immediate)
        if let player {
            player.stop()
            self.player = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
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

    nonisolated func audioPlayerDidFinishPlaying(_ done: AVAudioPlayer, successfully flag: Bool) {
        let id = ObjectIdentifier(done)
        Task { @MainActor in if let player, ObjectIdentifier(player) == id { stop() } }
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
