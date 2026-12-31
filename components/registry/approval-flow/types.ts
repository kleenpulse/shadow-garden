export interface ApprovalOption {
	id: string;
	label: string;
	hint?: string;
	freeform?: boolean;
	placeholder?: string;
}

export interface ApprovalStep {
	id: string;
	kind: "single" | "multi";
	title: string;
	prompt?: string;
	options: ApprovalOption[];
	optional?: boolean;
	validate?: (answer: ApprovalAnswer, step: ApprovalStep) => string | null;
}

export interface ApprovalAnswer {
	optionIds: string[];
	other?: string;
}

export type ApprovalAnswers = Record<string, ApprovalAnswer>;

export interface ApprovalStrings {
	pass: string;
	progress: string;
	step: (at: number, of: number) => string;
	back: string;
	next: string;
	approve: string;
	edit: (title: string, answer: string) => string;
	change: string;
	revise: string;
	skipped: string;
	granted: string;
	stamp: string;
	recorded: (count: number) => string;
	choose: string;
	describe: string;
	other: string;
}

export const WORDS: ApprovalStrings = {
	pass: "Agent pass",
	progress: "Approval progress",
	step: (at, of) => `Step ${at} of ${of}`,
	back: "Back",
	next: "Next",
	approve: "Approve",
	edit: (title, answer) => `Change ${title}: ${answer}`,
	change: "Change",
	revise: "Revise",
	skipped: "Skipped",
	granted: "Access granted",
	stamp: "Granted",
	recorded: (count) => (count === 1 ? "1 decision is on the pass." : `${count} decisions are on the pass.`),
	choose: "Choose an option to continue.",
	describe: "Describe what you need instead.",
	other: "Type what you need instead",
};

export const EMPTY_ANSWER: ApprovalAnswer = { optionIds: [] };

export function answerFor(answers: ApprovalAnswers, stepId: string): ApprovalAnswer {
	return answers[stepId] ?? EMPTY_ANSWER;
}

export function freeformOption(step: ApprovalStep): ApprovalOption | undefined {
	return step.options.find((option) => option.freeform);
}

export function freeformActive(step: ApprovalStep, answer: ApprovalAnswer): boolean {
	const hatch = freeformOption(step);
	return Boolean(hatch && answer.optionIds.includes(hatch.id));
}

export function defaultValidate(answer: ApprovalAnswer, step: ApprovalStep, words: ApprovalStrings = WORDS): string | null {
	if (step.optional) return null;
	if (answer.optionIds.length === 0) return words.choose;
	if (freeformActive(step, answer) && !(answer.other ?? "").trim()) {
		return words.describe;
	}
	return null;
}

export function validateStep(answer: ApprovalAnswer, step: ApprovalStep, words: ApprovalStrings = WORDS): string | null {
	return step.validate ? step.validate(answer, step) : defaultValidate(answer, step, words);
}

export function labelId(stepId: string, optionId: string): string {
	return [stepId, optionId].map(encodeURIComponent).join("/");
}

export interface Tape {
	id: string;
	text: string;
	isTyped: boolean;
}

export function tapesOf(step: ApprovalStep, answer: ApprovalAnswer): Tape[] {
	const typed = (answer.other ?? "").trim();
	return step.options
		.filter((option) => answer.optionIds.includes(option.id))
		.map((option) => ({ id: option.id, text: option.freeform && typed ? typed : option.label, isTyped: Boolean(option.freeform) }));
}

const lightOf = (rgb: number[]) => {
	const [r, g, b] = rgb.map((part) => (part <= 10 ? part / 3294.6 : ((part / 255 + 0.055) / 1.055) ** 2.4));
	return r * 0.2126 + g * 0.7152 + b * 0.0722;
};

export function summarise(step: ApprovalStep, answer: ApprovalAnswer, words: ApprovalStrings = WORDS): string {
	return tapesOf(step, answer).map((tape) => tape.text).join(", ") || words.skipped;
}

export function printColors(color: string): { tape: string; ink: string } {
	const hex = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.exec(color)?.[0].slice(1);
	if (!hex) return { tape: color, ink: "#fff" };
	const pairs = hex.length === 3 ? [...hex].map((digit) => digit + digit) : [hex.slice(0, 2), hex.slice(2, 4), hex.slice(4)];
	let rgb = pairs.map((pair) => Number.parseInt(pair, 16));
	if (lightOf(rgb) > 0.3) return { tape: color, ink: "#17141d" };
	while (lightOf(rgb) > 0.18) rgb = rgb.map((part) => part * 0.97);
	return { tape: `rgb(${rgb.map(Math.round).join(" ")})`, ink: "#fff" };
}
