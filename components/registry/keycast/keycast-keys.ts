export type KeycastPlatform = "mac" | "pc";

const MODS = ["Control", "Alt", "Shift", "Meta"] as const;
export type Mod = (typeof MODS)[number];

export interface Chord {
	mods: Mod[];
	key: string;
}

export interface Label {
	sign: string;
	wide: number;
}

const tableOf = (labels: Record<string, Label>) => new Map(Object.entries(labels));

const BOTH = tableOf({
	" ": { sign: "␣", wide: 2.4 },
	Escape: { sign: "Esc", wide: 1.15 },
	ArrowUp: { sign: "↑", wide: 1 },
	ArrowDown: { sign: "↓", wide: 1 },
	ArrowLeft: { sign: "←", wide: 1 },
	ArrowRight: { sign: "→", wide: 1 },
	PageUp: { sign: "PgUp", wide: 1.3 },
	PageDown: { sign: "PgDn", wide: 1.3 },
});

const LABELS: Record<KeycastPlatform, Map<string, Label>> = {
	mac: tableOf({
		Control: { sign: "⌃", wide: 1.2 },
		Alt: { sign: "⌥", wide: 1.2 },
		Shift: { sign: "⇧", wide: 1.6 },
		Meta: { sign: "⌘", wide: 1.3 },
		Enter: { sign: "⏎", wide: 1.8 },
		Backspace: { sign: "⌫", wide: 1.6 },
		Delete: { sign: "⌦", wide: 1.3 },
		Tab: { sign: "⇥", wide: 1.5 },
		CapsLock: { sign: "⇪", wide: 1.6 },
	}),
	pc: tableOf({
		Control: { sign: "Ctrl", wide: 1.4 },
		Alt: { sign: "Alt", wide: 1.25 },
		Shift: { sign: "Shift", wide: 1.8 },
		Meta: { sign: "⊞", wide: 1.25 },
		Enter: { sign: "Enter", wide: 2 },
		Backspace: { sign: "Backspace", wide: 2.2 },
		Delete: { sign: "Del", wide: 1.1 },
		Tab: { sign: "Tab", wide: 1.5 },
		CapsLock: { sign: "Caps", wide: 1.7 },
	}),
};

export const isMod = (key: string): key is Mod => (MODS as readonly string[]).includes(key);

export const isLetter = ({ mods, key }: Chord) => mods.length === 0 && [...key].length === 1;

const signOf = (key: string) => {
	const capital = key.toUpperCase();
	return [...key].length === 1 && capital.length === key.length ? capital : key;
};

export function labelOf(key: string, platform: KeycastPlatform): Label {
	const known = LABELS[platform].get(key) ?? BOTH.get(key);
	if (known) return known;
	const sign = signOf(key);
	return { sign, wide: sign.length < 3 ? 1 : Math.min(3, 0.6 + sign.length * 0.2) };
}

export function readKeys(keys: string): Chord {
	const parts = keys.split(/\+(?!$)/);
	const key = parts.pop() ?? "";
	return { mods: MODS.filter((mod) => parts.includes(mod)), key };
}

export const writeKeys = ({ mods, key }: Chord) => [...mods, signOf(key)].join("+");

export const isKey = (event: Event) => event instanceof KeyboardEvent && event.key !== "";

export function chordOf(event: KeyboardEvent): Chord | null {
	if (event.isComposing || isMod(event.key) || /^(AltGraph|Dead|Unidentified)$/.test(event.key)) return null;
	const isPlain = !event.getModifierState("AltGraph");
	const held = { Control: isPlain && event.ctrlKey, Alt: isPlain && event.altKey, Shift: event.shiftKey, Meta: event.metaKey };
	return { mods: MODS.filter((mod) => held[mod]), key: event.key };
}

const isField = (at: HTMLElement) => at.isContentEditable || /^(input|textarea|select)$/.test(at.localName);

const mayHideField = (at: HTMLElement) => {
	if (at.shadowRoot) return false;
	const canTakeFocus = at.tabIndex >= 0 || at.hasAttribute("tabindex");
	return at.localName.includes("-") || (!canTakeFocus && /^(article|aside|blockquote|div|footer|h[1-6]|header|main|nav|p|section|span)$/.test(at.localName));
};

export const isWriting = (at: EventTarget | undefined) => at instanceof HTMLElement && (isField(at) || mayHideField(at));
