import { useState } from "preact/hooks";

import type { Pack } from "../core/pack";
import { learningProfile, planFor, type Focus } from "../core/planner";
import type { Study } from "../core/rounds";
import type { Bank } from "../core/types";
import { isBuiltIn, type Subject } from "../subjects/course";
import { Icon } from "./parts";
import "./profile.css";

interface Props {
    bank: Bank;
    pack: Pack;
    study: Study;
    subject: Subject;
    onPlay: (unit: string, topic: string) => void;
}

const choices: Focus[] = ["Balanced", "Catch up", "New topics"];
const ratio = (s: { correct: number; total: number }) => s.total ? `${s.correct}/${s.total}` : "—";
const countOf = (n: number, item: string, plural = item + "s") => n + " " + (n === 1 ? item : plural);

function Profile({ study, now }: { study: Study; now: number }) {
    const p = learningProfile(study, now);
    const peak = Math.max(1, ...p.weeks.map((w) => w.checks));
    return <section class="card learner-profile">
        <div class="stack">
            <h2>Your learning profile</h2>
            <span class="muted">All time · {countOf(p.checks, "lesson check")} across {countOf(p.days, "study day")}</span>
        </div>
        {p.checks === 0 ? <p class="note">Complete a lesson check to start tracking accuracy and confidence. Return to the same question after a day to see how much you remember.</p> : <>
            <div class="profile-counts">
                <div><b>{ratio(p.first)}</b>First tries correct</div>
                <div><b>{ratio(p.delayed)}</b>24h+ returns correct</div>
            </div>
            <p class="muted">A return counts when at least 24 hours have passed since your previous check on the same question.</p>
            <div class="profile-chart">
                <b>Weekly checks</b>
                <div class="profile-bars">
                    {p.weeks.map((week, i) => <div key={i} class="profile-week">
                        <b>{week.checks}</b>
                        <span aria-hidden="true" style={{ height: 60 * week.checks / peak + "px" }}>
                            <i style={{ height: week.checks ? 100 * week.correct / week.checks + "%" : 0 }} />
                        </span>
                        <small>{["3w ago", "2w ago", "1w ago", "Last 7d"][i]}</small>
                        <small>{week.correct} right</small>
                    </div>)}
                </div>
            </div>
            <div class="stack">
                <b>Confidence</b>
                {p.confident > 0 && <span>{countOf(p.confidentMisses, "miss", "misses")} in {countOf(p.confident, "answer")} marked Sure.</span>}
                {p.checks > p.confident && <span>Correct when unsure · {p.unsureCorrect}/{p.checks - p.confident}</span>}
                <p class="muted">{p.confidentMisses ? "Before marking Sure, try explaining why the closest alternative fails."
                    : p.unsureCorrect ? "For an unsure answer, identify which detail would settle it."
                    : "Keep choosing confidence before you check the answer."}</p>
            </div>
        </>}
        {p.reflection && <div class="stack">
            <b>In your own reflections</b>
            <span>You chose “{p.reflection.label}” on {p.reflection.days} different days.</span>
            <p class="muted">{p.reflection.action}</p>
        </div>}
        <div class="profile-practice">
            <b>Other practice</b>
            <span>{countOf(p.cases, "case reflection")} · {countOf(p.explanations, "teach-back")} · {countOf(p.snapshots, "imported topic summary", "imported topic summaries")}</span>
            <p class="muted">These can suggest lessons. Only graded work affects concept mastery and review dates.</p>
        </div>
    </section>;
}

export function LearningPlan({ bank, pack, study, subject, onPlay }: Props) {
    const [focus, choose] = useState<Focus>("Balanced");
    const [count, limit] = useState(3);
    const now = Date.now();
    const picks = planFor(subject, pack, bank, study, now, focus).slice(0, count);
    return <div class="profile-layout">
        <section class="card study-plan">
            <div class="stack">
                <h2>Pick your next lesson</h2>
                <p class="muted">Your plan adjusts after each check. You can practise ahead of the map.</p>
            </div>
            <div class="choices" role="group" aria-label="Study focus">
                {choices.map((item) => <button key={item} aria-pressed={item === focus} onClick={() => choose(item)}>{item}</button>)}
            </div>
            <label class="field">
                Lessons to suggest
                <select value={count} onChange={(event) => limit(Number(event.currentTarget.value))}>
                    {[1, 3, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
            </label>
            <div class="plan-list" aria-live="polite">
                {picks.length === 0 && <p class="note">{focus === "New topics" ? "No new topics left in the loaded lessons."
                    : focus === "Catch up" ? "No catch-up lessons right now. Try a new topic or come back when a review is due."
                    : "No lessons due right now. Check the map for challenges or choose a topic in the graph."}</p>}
                {picks.map(({ topic: t, reason, approach }, i) => <button class="plan-step" key={JSON.stringify([t.unit, t.topic])}
                    onClick={() => onPlay(t.unit, t.topic)}>
                    <span class="plan-number">{i + 1}</span>
                    <span class="stack">
                        <span class="plan-type">{approach}</span>
                        <b>{t.topic}</b>
                        <small>{t.unit.replace(/^Study Unit (\d+): /, "Unit $1 · ")}</small>
                        <span class="plan-why">{reason}</span>
                    </span>
                    <Icon name="next" />
                </button>)}
            </div>
            <details class="plan-policy">
                <summary>How the plan adapts</summary>
                <p class="muted">Balanced starts with errors, uncertainty and due checks. Catch up also includes flagged practice and any foundations it needs. New topics concentrates on untried lessons.</p>
                <p class="muted">{isBuiltIn(subject)
                    ? "New checks favour application. Misses and uncertainty favour core questions. Confident success favours stretch questions. These are estimates and depend on the remaining questions."
                    : "Imported questions have no difficulty labels. After repeated misses or uncertainty, you get an extra worked example."} Scheduled reviews always use the due question.</p>
            </details>
        </section>
        <Profile study={study} now={now} />
    </div>;
}
