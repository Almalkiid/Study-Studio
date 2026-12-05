import { render } from "preact";

export function mount(root: Element) {
    render(<main class="page"><h1>Study Studio</h1></main>, root);
}
