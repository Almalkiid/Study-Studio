export interface Question {
    id: string;
    section: string;
    topic: string;
    unit: string;
    text: string;
    options: string[];
    /** Index of the correct option */
    answer: number;
    explanation: string;
}

export interface Section {
    name: string;
    /** Share of the real exam; only the proportions matter */
    weight: number;
}

export interface Bank {
    name: string;
    sections: Section[];
    questions: Question[];
}

export interface Attempt {
    id: string;
    at: number;
    chosen: number;
    sure: boolean;
    right: boolean;
}

export interface Answer {
    chosen: number | null;
    sure: boolean;
}

export interface CurrentSet {
    kind: "new" | "retest";
    ids: string[];
    answers: Answer[];
    index: number;
}

/** How a set is shared out: by exam share, the same from each, or any questions */
export type Mix = "exam" | "equal" | "random";

export interface SetChoice {
    setSize: number;
    mix: Mix;
    /** The chosen topics, as topicKey gives them. Empty means all */
    topics: string[];
}

export interface Settings extends SetChoice {
    dailyGoal: number;
    /** 0 to 1 */
    target: number;
}

export interface Progress {
    version: 1;
    attempts: Attempt[];
    current: CurrentSet | null;
    /** The last finished set, shown on the results screen */
    last: CurrentSet | null;
    settings: Settings;
}

export interface Backup {
    app: "test-prep-studio";
    version: 1;
    bank: Bank;
    progress: Progress;
}
