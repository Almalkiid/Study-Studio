/** Scenery beside the map's path: original drawings, one landscape per world, shaded for a 3D feel. */

const Shadow = ({ w = 60 }: { w?: number }) => <ellipse cx="50" cy="94" rx={w / 2} ry="5" fill="rgb(0 0 0 / 14%)" />;

const Defs = ({ id, from, to }: { id: string; from: string; to: string }) => (
    <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="75%">
            <stop offset="0" stop-color={from} />
            <stop offset="1" stop-color={to} />
        </radialGradient>
    </defs>
);

const RoundTree = () => (
    <svg viewBox="0 0 100 100"><Defs id="rt" from="#7ee07a" to="#2f9b45" />
        <Shadow w={56} />
        <path d="M46 92V60h8v32z" fill="#8a5a33" /><path d="M50 92V60h4v32z" fill="#6e4426" />
        <circle cx="34" cy="50" r="20" fill="url(#rt)" /><circle cx="66" cy="50" r="20" fill="url(#rt)" />
        <circle cx="50" cy="34" r="24" fill="url(#rt)" />
        <ellipse cx="42" cy="24" rx="9" ry="5" fill="#fff" opacity=".35" />
    </svg>
);

const Pine = () => (
    <svg viewBox="0 0 100 100"><defs><linearGradient id="pn" x1="0" x2="1"><stop offset="0" stop-color="#4fbf63" /><stop offset=".55" stop-color="#2f9b45" /><stop offset="1" stop-color="#1f7535" /></linearGradient></defs>
        <Shadow w={44} />
        <path d="M47 92V76h6v16z" fill="#7a4b2a" />
        <path d="M50 8 74 44H26z" fill="url(#pn)" /><path d="M50 26 80 62H20z" fill="url(#pn)" /><path d="M50 44 84 80H16z" fill="url(#pn)" />
    </svg>
);

const Bush = () => (
    <svg viewBox="0 0 100 100"><Defs id="bs" from="#8be08a" to="#3a9f4c" />
        <Shadow w={70} />
        <circle cx="32" cy="76" r="16" fill="url(#bs)" /><circle cx="68" cy="76" r="16" fill="url(#bs)" /><circle cx="50" cy="68" r="20" fill="url(#bs)" />
        <circle cx="40" cy="70" r="3" fill="#ff6b8a" /><circle cx="60" cy="64" r="3" fill="#ffd34d" /><circle cx="66" cy="78" r="3" fill="#ff6b8a" />
    </svg>
);

const Mushroom = () => (
    <svg viewBox="0 0 100 100"><Defs id="ms" from="#ff8a7a" to="#d6342b" />
        <Shadow w={40} />
        <path d="M42 92 44 66h12l2 26z" fill="#f5ead8" /><path d="M50 92 51 66h5l2 26z" fill="#ddd0bb" />
        <path d="M22 68a28 24 0 0 1 56 0z" fill="url(#ms)" />
        <circle cx="38" cy="56" r="4" fill="#fff" /><circle cx="56" cy="50" r="5" fill="#fff" /><circle cx="66" cy="62" r="3" fill="#fff" />
    </svg>
);

const Palm = () => (
    <svg viewBox="0 0 100 100"><Defs id="pl" from="#6fe0b0" to="#1f9a78" />
        <Shadow w={46} />
        <path d="M48 92c0-22 2-40 8-58l5 2c-5 18-7 36-6 56z" fill="#b07a45" />
        <path d="M58 30C44 18 26 20 14 32c14-4 28-2 44 2z" fill="url(#pl)" /><path d="M58 30c10-14 28-18 38-8-12 0-26 2-38 12z" fill="url(#pl)" />
        <path d="M58 32C48 34 36 46 32 60c8-10 16-18 28-24z" fill="url(#pl)" /><path d="M60 32c12 2 24 14 26 28-8-10-16-16-28-22z" fill="url(#pl)" />
        <circle cx="56" cy="34" r="4" fill="#7a4b2a" />
    </svg>
);

const Rock = () => (
    <svg viewBox="0 0 100 100"><defs><linearGradient id="rk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9d2dc" /><stop offset="1" stop-color="#7b8796" /></linearGradient></defs>
        <Shadow w={64} />
        <path d="M18 92 28 62l18-12 20 6 16 18 4 18z" fill="url(#rk)" /><path d="M46 50l6 20-34 22 10-30z" fill="#fff" opacity=".25" />
        <path d="M64 70 80 82" stroke="#6b7684" stroke-width="2" stroke-linecap="round" />
    </svg>
);

const Lighthouse = () => (
    <svg viewBox="0 0 100 100"><Shadow w={40} />
        <path d="M38 92 42 34h16l4 58z" fill="#f4f6fa" /><path d="M50 92V34h8l4 58z" fill="#d7dde7" />
        <path d="M40 54h20l1 10H39zM39 76h22l1 10H38z" fill="#e5484d" />
        <path d="M40 24h20v10H40z" fill="#ffd34d" /><path d="M38 20h24l-12-10z" fill="#e5484d" />
        <path d="M60 28l26-8v16z" fill="#ffd34d" opacity=".45" />
    </svg>
);

const Waves = () => (
    <svg viewBox="0 0 100 100">
        <path d="M8 74c8-6 14-6 22 0s14 6 22 0 14-6 22 0 14 6 18 2" fill="none" stroke="#5bc6e8" stroke-width="5" stroke-linecap="round" />
        <path d="M18 88c8-6 14-6 22 0s14 6 22 0 14-6 22 0" fill="none" stroke="#9adff2" stroke-width="5" stroke-linecap="round" />
    </svg>
);

const Cactus = () => (
    <svg viewBox="0 0 100 100"><defs><linearGradient id="cc" x1="0" x2="1"><stop offset="0" stop-color="#7fd07a" /><stop offset="1" stop-color="#3f9a46" /></linearGradient></defs>
        <Shadow w={44} />
        <path d="M42 92V30a8 8 0 0 1 16 0v62z" fill="url(#cc)" />
        <path d="M42 62H32a8 8 0 0 1-8-8V42a5 5 0 0 1 10 0v10h8zM58 54h8V40a5 5 0 0 1 10 0v14a8 8 0 0 1-8 8H58z" fill="url(#cc)" />
        <circle cx="50" cy="22" r="4" fill="#ff6b8a" />
    </svg>
);

const Mesa = () => (
    <svg viewBox="0 0 100 100"><defs><linearGradient id="me" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb26b" /><stop offset="1" stop-color="#c8642a" /></linearGradient></defs>
        <Shadow w={80} />
        <path d="M10 92 22 50h56l12 42z" fill="url(#me)" /><path d="M22 50h56l2 8H20z" fill="#ffd0a0" />
        <path d="M18 70h64M14 82h72" stroke="#b5561f" stroke-width="2" opacity=".5" />
    </svg>
);

const Balloon = () => (
    <svg viewBox="0 0 100 100"><Defs id="bl" from="#ffd36b" to="#ff7a3d" />
        <path d="M50 8a24 26 0 0 0-24 26c0 14 14 24 20 34h8c6-10 20-20 20-34A24 26 0 0 0 50 8z" fill="url(#bl)" />
        <path d="M50 8c-8 6-10 18-8 30 2 12 4 22 4 30M50 8c8 6 10 18 8 30-2 12-4 22-4 30" fill="none" stroke="#e5484d" stroke-width="3" />
        <path d="M46 68l-2 10M54 68l2 10" stroke="#8a5a33" stroke-width="1.5" /><rect x="42" y="78" width="16" height="10" rx="2" fill="#a86a3a" />
    </svg>
);

const SUN = () => (
    <svg viewBox="0 0 100 100"><Defs id="sn" from="#fff1a8" to="#ffb23d" /><circle cx="50" cy="50" r="22" fill="url(#sn)" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M50 14v-8" stroke="#ffc94d" stroke-width="5" stroke-linecap="round" transform={`rotate(${a} 50 50)`} />)}
    </svg>
);

const THEMES = [
    [RoundTree, Pine, Bush, Mushroom, Pine, RoundTree],
    [Palm, Rock, Lighthouse, Waves, Palm, Rock],
    [Cactus, Mesa, Balloon, Cactus, SUN, Mesa],
];

/** One piece of scenery for this world, picked in turn so neighbours differ. */
export function Scenery({ world, index }: { world: number; index: number }) {
    const theme = THEMES[world % THEMES.length];
    const Piece = theme[index % theme.length];
    return <Piece />;
}
