import { draftBook } from "./book";

self.onmessage = (event: MessageEvent<Parameters<typeof draftBook>>) => {
    try {
        self.postMessage({ draft: draftBook(...event.data) });
    } catch (err) {
        self.postMessage({ error: err instanceof Error ? err.message : "Could not create lessons." });
    }
};
