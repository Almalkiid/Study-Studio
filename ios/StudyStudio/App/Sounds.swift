import AVFoundation

/// Soft notes made here rather than played from a file: start, length and pitch of each, as in the web app.
enum Tune {
    case right, wrong, cheer

    var notes: [(start: Double, length: Double, pitch: Double)] {
        switch self {
        case .right: [(0, 0.16, 659), (0.1, 0.28, 880)]
        case .wrong: [(0, 0.3, 294)]
        case .cheer: [(0, 0.16, 523), (0.11, 0.16, 659), (0.22, 0.16, 784), (0.33, 0.5, 1047)]
        }
    }

    /// 16-bit mono WAV
    var wav: Data {
        let rate = 44_100.0
        var wave = [Double](repeating: 0, count: Int(rate * notes.map { $0.start + $0.length }.max()!))
        for note in notes {
            for i in 0..<Int(note.length * rate) {
                let at = Double(i) / rate
                let level = min(at / 0.02, 1) * pow(0.01, max(at - 0.02, 0) / note.length) * min((note.length - at) / 0.02, 1)
                let place = Int(note.start * rate) + i
                if place < wave.count { wave[place] += 0.16 * level * sin(2 * .pi * note.pitch * at) }
            }
        }
        var data = Data()
        func add<T: FixedWidthInteger>(_ n: T) { withUnsafeBytes(of: n.littleEndian) { data.append(contentsOf: $0) } }
        let size = UInt32(wave.count * 2)
        data.append(contentsOf: "RIFF".utf8); add(size + 36); data.append(contentsOf: "WAVEfmt ".utf8)
        add(UInt32(16)); add(UInt16(1)); add(UInt16(1)); add(UInt32(rate)); add(UInt32(rate) * 2); add(UInt16(2)); add(UInt16(16))
        data.append(contentsOf: "data".utf8); add(size)
        for v in wave { add(Int16(max(-1, min(1, v)) * 32_767)) }
        return data
    }
}

@MainActor
enum Sounds {
    static let key = "sounds"
    private static var players: [Tune: AVAudioPlayer] = [:]

    /// Plays nothing unless sounds are turned on. Ambient: silent with the silent switch, and music keeps playing.
    static func play(_ tune: Tune) {
        guard UserDefaults.standard.bool(forKey: key) else { return }
        let session = AVAudioSession.sharedInstance()
        if session.category != .ambient { try? session.setCategory(.ambient) }
        if players[tune] == nil { players[tune] = try? AVAudioPlayer(data: tune.wav) }
        players[tune]?.currentTime = 0
        players[tune]?.play()
    }
}
