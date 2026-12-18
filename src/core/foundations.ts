import type { MapNode, NodeStatus } from "./map";
import type { TopicPack } from "./pack";
import { isBuiltIn, type Subject } from "../subjects/course";

// Hand-authored prerequisite links between stable lesson IDs. A book's reading order alone
// is insufficient evidence to infer prerequisites. Learners can always continue directly.
const prerequisites: Record<string, string[]> = {
    "statistics/1/2": ["statistics/1/1"],
    "statistics/2/1": ["statistics/1/3"],
    "statistics/2/2": ["statistics/2/1"],
    "statistics/2/3": ["statistics/1/3"],
    "physics/1/2": ["physics/1/1"],
    "physics/1/3": ["physics/1/2"],
    "physics/2/2": ["physics/2/1", "physics/1/3"],
    "physics/2/3": ["physics/2/1"],
};
export const lessonId = (topic: TopicPack) => topic.cards[0]?.id.split("/").slice(0, 3).join("/") ?? "";
export const foundationIds = (subject: Subject, topic: TopicPack): readonly string[] =>
    isBuiltIn(subject) ? prerequisites[lessonId(topic)] ?? [] : [];

export function foundationFor(subject: Subject, node: MapNode, nodes: MapNode[], status: Map<string, NodeStatus>) {
    if (!node.topic) return;
    const candidates = foundationIds(subject, node.topic);
    return candidates.map((id) => nodes.find((n) => n.playable && n.topic && lessonId(n.topic) === id))
        .find((item) => item && status.get(item.id)?.progress?.mastery !== "Demonstrated");
}
