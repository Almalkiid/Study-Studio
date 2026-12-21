/// Who climbs along: the learner's choice in Settings, for this device only. It is never part of the study record.
public enum Friend: String, CaseIterable, Sendable {
    case panda, kid, fox, penguin

    public static let key = "friend"

    /// The saved choice. Nothing saved, or a name this version does not know, is the red panda.
    public static func of(_ saved: String?) -> Friend { saved.flatMap(Friend.init) ?? .panda }

    public var name: String {
        switch self {
        case .panda: "Red panda"
        case .kid: "Baby goat"
        case .fox: "Fox cub"
        case .penguin: "Penguin chick"
        }
    }

    public enum Mood: String, Sendable { case smile, think, happy }

    /// The drawing in the asset catalog. The web app has the same drawings.
    public func picture(_ mood: Mood) -> String { "friend-\(rawValue)-\(mood.rawValue)" }
}
