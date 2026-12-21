import Foundation

/// Fill-the-blank picture questions, built the same way as the web app's (src/core/blanks.ts).
public let blankSuffix = "#blank"
public let blankPrompt = "Which word fills the gap in the picture?"
private let gap = "_____"

// A caption keyword is a bold tspan, the way the drawings highlight the idea to remember.
private let keyword = try! NSRegularExpression(
    pattern: #"(<tspan\b[^>]*\bfont-weight="(?:800|900|bold)"[^>]*>)([^<]{2,24})(</tspan>)"#)
private let letter = try! NSRegularExpression(pattern: #"\p{L}"#)

private func plain(_ s: String) -> String {
    s.replacingOccurrences(of: "&amp;", with: "&").replacingOccurrences(of: "&lt;", with: "<")
        .replacingOccurrences(of: "&gt;", with: ">").replacingOccurrences(of: "&quot;", with: "\"")
        .replacingOccurrences(of: "&#39;", with: "'").trimmingCharacters(in: .whitespacesAndNewlines)
}

private func fold(_ s: String) -> String { s.lowercased(with: Locale(identifier: "en")) }

/// FNV-1a over UTF-16 code units, the same value as the web app's.
public func stableHash(_ text: String) -> UInt32 {
    var h: UInt32 = 0x811c9dc5
    for u in text.utf16 {
        h ^= UInt32(u)
        h = h &* 0x01000193
    }
    return h
}

/// Highlighted caption words in reading order. Symbols and repeats are skipped.
public func keywords(_ svg: String) -> [String] {
    let ns = svg as NSString
    var out: [String] = []
    for m in keyword.matches(in: svg, range: NSRange(location: 0, length: ns.length)) {
        let word = plain(ns.substring(with: m.range(at: 2)))
        let has = letter.firstMatch(in: word, range: NSRange(location: 0, length: (word as NSString).length)) != nil
        if has && !out.contains(where: { fold($0) == fold(word) }) { out.append(word) }
    }
    return out
}

/// The drawing with one keyword replaced by a gap. Its colour and weight stay, so the gap stands out.
public func blankDrawing(_ svg: String, _ word: String) -> String {
    let ns = svg as NSString
    for m in keyword.matches(in: svg, range: NSRange(location: 0, length: ns.length))
    where fold(plain(ns.substring(with: m.range(at: 2)))) == fold(word) {
        return ns.replacingCharacters(in: m.range(at: 2), with: gap)
    }
    return svg
}

/// A picture question from an explanation card's drawing: one highlighted word is hidden, the other choices come
/// from the topic's other drawings. nil when there are too few words.
public func blankCard(_ topic: TopicPack, _ source: Card) -> Card? {
    guard let image = cardImage(source) else { return nil }
    let own = keywords(image)
    if own.isEmpty { return nil }
    let word = own[Int(stableHash(source.id) % UInt32(own.count))]
    var taken = Set(own.map(fold))
    var pool: [String] = []
    for card in topic.cards where card != source {
        guard let other = cardImage(card) else { continue }
        for w in keywords(other) where taken.insert(fold(w)).inserted { pool.append(w) }
    }
    if pool.count < 2 { return nil }
    let ranked = pool.map { (w: $0, h: stableHash(source.id + "\n" + $0)) }
        .stableSorted { $0.h != $1.h ? $0.h < $1.h : jsLess($0.w, $1.w) }.map(\.w)
    let answer = Int(stableHash(source.id + blankSuffix) % 3)
    var choices = [ranked[0], ranked[1]]
    choices.insert(word, at: answer)
    return Card(id: source.id + blankSuffix, kind: .pick, prompt: blankPrompt, choices: choices, answer: answer,
                why: "The missing word is “\(word)”. \(source.prompt)", angle: source.angle,
                image: blankDrawing(image, word))
}

public extension Card {
    var isBlank: Bool { id.hasSuffix(blankSuffix) }
}

private let captionPattern = try! NSRegularExpression(pattern: #"<text\b[^>]*>([\s\S]*?)</text>"#)

/// Options as they are read aloud, by letter
func spokenList(_ options: [String]) -> String {
    zip("ABCDEFGH", options).map { "\($0). \($1)" }.joined(separator: ". ")
}

/// A gap is read as "blank".
func spoken(_ text: String) -> String { text.replacingOccurrences(of: "_{2,}", with: "blank", options: .regularExpression) }

/// A card as it is read aloud. A picture question includes the caption around the gap, because the drawing is the question.
public func spokenCard(_ card: Card) -> String {
    let image = card.isBlank ? cardImage(card) ?? "" : ""
    let caption = captionPattern.matches(in: image, range: NSRange(image.startIndex..., in: image))
        .compactMap { Range($0.range(at: 1), in: image).map { plain(image[$0].replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)) } }
        .first { $0.contains("__") }
    return spoken([card.prompt, caption ?? "", card.kind == .explain ? "" : spokenList(card.choices)].filter { !$0.isEmpty }.joined(separator: " "))
}

public func spokenQuestion(_ q: Question) -> String { spoken("\(q.text) \(spokenList(q.options))") }

/// Picture questions for drawings the learner has already seen in this topic.
public func seenBlanks(_ topic: TopicPack, _ shown: [String]) -> [Card] {
    let seen = Set(shown)
    return topic.cards.filter { $0.kind == .explain && seen.contains($0.id) }.compactMap { blankCard(topic, $0) }
}
