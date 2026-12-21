import Foundation

/// What a card does. "explain" teaches one idea; the others ask a question. Every kind ends in a tap and a short answer.
public enum CardKind: String, Codable, CaseIterable, Sendable {
    case explain, myth, pick, scenario, spot
}

public struct Card: Codable, Hashable, Identifiable, Sendable {
    public var id: String
    public var kind: CardKind
    public var prompt: String
    public var choices: [String]
    /// Index of the right choice
    public var answer: Int
    /// Shown after the tap: at most two short sentences
    public var why: String
    /// Another way into the topic, for after an unsure or wrong answer
    public var angle: Bool?
    /// The source page this card's fact comes from
    public var page: Int?
    /// A drawing of the idea, as SVG text, shown under an explanation
    public var image: String?

    public init(id: String, kind: CardKind, prompt: String, choices: [String], answer: Int, why: String,
                angle: Bool? = nil, page: Int? = nil, image: String? = nil) {
        self.id = id; self.kind = kind; self.prompt = prompt; self.choices = choices; self.answer = answer
        self.why = why; self.angle = angle; self.page = page; self.image = image
    }

    var isAngle: Bool { angle == true }
    var isExplain: Bool { kind == .explain }
}

public struct TopicPack: Codable, Hashable, Sendable {
    /// Written exactly as the question bank writes it, so the check questions can be found
    public var unit: String
    public var topic: String
    public var cards: [Card]

    public init(unit: String, topic: String, cards: [Card]) { self.unit = unit; self.topic = topic; self.cards = cards }

    var key: String { "\(unit)\n\(topic)" }
}

public struct Pack: Codable, Hashable, Sendable {
    public var subject: String
    /// The book the pages refer to, such as "HOCK"
    public var source: String?
    public var topics: [TopicPack]

    public init(subject: String, source: String? = nil, topics: [TopicPack]) {
        self.subject = subject; self.source = source; self.topics = topics
    }
}

/// A new round opens with 2 explanations then 2 questions; another angle is 1 of each, twice
private let needed = 2
private let myth = ["Myth", "Fact"]
private let imageMax = 20_000

private func regex(_ pattern: String, _ options: NSRegularExpression.Options = []) -> NSRegularExpression {
    // The patterns are fixed text, so a failure here is a programming error.
    try! NSRegularExpression(pattern: pattern, options: options)
}

private let svgWhole = regex(#"\A<svg[\s>][\s\S]*</svg>\z"#)
private let svgOpen = regex(#"<svg[\s>]"#, .caseInsensitive)
private let svgClose = regex(#"</svg>"#, .caseInsensitive)
private let svgBanned = regex(#"<(script|foreignObject|style|set|animate\w*)[\s>/]|@import|image-set|\\"#, .caseInsensitive)
private let svgHandler = regex(#"<[^>]*\son[a-z]+\s*="#, .caseInsensitive)
private let svgLink = regex(#"href\s*=\s*["']([^"']*)|url\(\s*["']?([^)"']*)"#, .caseInsensitive)

private func count(_ re: NSRegularExpression, in s: String) -> Int {
    re.numberOfMatches(in: s, range: NSRange(s.startIndex..., in: s))
}

/// A plain drawing: one <svg> with no script, event handler, embedded page, style sheet, animation or escape,
/// and links only to its own parts. The app shows it the way a web page shows an image, where a drawing can
/// neither run script nor load anything; this check keeps packs safe if that ever changes.
func isPlainDrawing(_ s: String) -> Bool {
    let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
    guard count(svgWhole, in: t) == 1, count(svgOpen, in: t) == 1, count(svgClose, in: t) == 1,
          count(svgBanned, in: t) == 0, count(svgHandler, in: t) == 0 else { return false }
    let ns = t as NSString
    for m in svgLink.matches(in: t, range: NSRange(location: 0, length: ns.length)) {
        let r1 = m.range(at: 1), r2 = m.range(at: 2)
        let target = r1.location != NSNotFound ? ns.substring(with: r1) : r2.location != NSNotFound ? ns.substring(with: r2) : ""
        if !target.hasPrefix("#") { return false }
    }
    return true
}

/// The drawing to show on a card, or nothing. Checked again here because a pack kept on the device may predate the check.
public func cardImage(_ card: Card) -> String? {
    guard card.kind == .explain || card.id.hasSuffix("#blank"), let image = card.image, image.utf16.count <= imageMax, isPlainDrawing(image) else { return nil }
    return image
}

/// Everything wrong with a pack, one line each. Empty when it is fine.
public func checkPack(_ pack: Pack) -> [String] {
    if pack.topics.isEmpty { return ["Not a card pack"] }
    var problems: [String] = []
    var seen = Set<String>()
    for topic in pack.topics {
        let groups: [(String, [Card])] = [
            ("explanations", topic.cards.filter { !$0.isAngle && $0.isExplain }),
            ("questions", topic.cards.filter { !$0.isAngle && !$0.isExplain }),
            ("angle explanations", topic.cards.filter { $0.isAngle && $0.isExplain }),
            ("angle questions", topic.cards.filter { $0.isAngle && !$0.isExplain }),
        ]
        for (name, cards) in groups where cards.count < needed {
            problems.append("\(topic.topic): needs \(needed) \(name), has \(cards.count)")
        }
        for c in topic.cards {
            if seen.contains(c.id) { problems.append("\(c.id): id used twice") }
            seen.insert(c.id)
            if c.choices.count < 2 || c.choices.count > 4 { problems.append("\(c.id): needs 2 to 4 choices") }
            if c.answer < 0 || c.answer >= c.choices.count { problems.append("\(c.id): answer is not one of the choices") }
            if c.kind == .myth && c.choices != myth { problems.append("\(c.id): a myth card's choices are Myth, Fact") }
            if c.prompt.utf16.count > 200 { problems.append("\(c.id): prompt is over 200 characters") }
            if c.why.utf16.count > 240 { problems.append("\(c.id): why is over 240 characters") }
            if let page = c.page, page <= 0 { problems.append("\(c.id): page is not a page number") }
            if let image = c.image {
                if !isPlainDrawing(image) { problems.append("\(c.id): picture is not a plain drawing") }
                else if image.utf16.count > imageMax { problems.append("\(c.id): picture is over \(imageMax) characters") }
                else if c.kind != .explain { problems.append("\(c.id): a picture goes on an explanation card") }
            }
        }
    }
    return problems
}

/// Several packs of one subject joined into one: the first subject, the first source found, every topic.
public func joinPacks(_ packs: [Pack]) -> Pack {
    Pack(subject: packs[0].subject, source: packs.first { $0.source != nil }?.source, topics: packs.flatMap(\.topics))
}

public enum PackRead: Equatable {
    case pack(Pack)
    case problem(String)
}

/// Opens a pack file: one pack or a list of packs of one subject. The first problem, in plain words, if it cannot be used.
public func readPackFile(_ data: Data) -> PackRead {
    let decoder = JSONDecoder()
    let packs: [Pack]
    if let list = try? decoder.decode([Pack].self, from: data) { packs = list }
    else if let one = try? decoder.decode(Pack.self, from: data) { packs = [one] }
    else { return .problem("That is not a study pack.") }
    if packs.isEmpty || packs.contains(where: { $0.topics.isEmpty }) { return .problem("That is not a study pack.") }
    for p in packs {
        if let first = checkPack(p).first { return .problem(first) }
    }
    if Set(packs.map(\.subject)).count > 1 { return .problem("Every pack in the file must be the same subject.") }
    let pack = joinPacks(packs)
    var keys = Set<String>()
    for t in pack.topics {
        if !keys.insert(t.key).inserted { return .problem("\(t.topic) is in the file twice.") }
    }
    var ids = Set<String>()
    for c in pack.topics.flatMap(\.cards) {
        if !ids.insert(c.id).inserted { return .problem("\(c.id): id used twice") }
    }
    return .pack(pack)
}
