"use client";

import { useCallback, useMemo, useReducer } from "react";
import {
	answerFor,
	freeformOption,
	validateStep,
	type ApprovalAnswer,
	type ApprovalAnswers,
	type ApprovalStep,
	type ApprovalStrings,
} from "./types";

interface FlowState {
	index: number;
	answers: ApprovalAnswers;
	error: string | null;
	rejected: number;
	direction: 1 | -1;
	submitted: boolean;
}

type FlowAction =
	| { type: "toggle"; step: ApprovalStep; optionId: string }
	| { type: "other"; stepId: string; value: string }
	| { type: "advance"; error: string | null; last: boolean }
	| { type: "back" }
	| { type: "edit"; index: number }
	| { type: "reset" };

const INITIAL: FlowState = {
	index: 0,
	answers: {},
	error: null,
	rejected: 0,
	direction: 1,
	submitted: false,
};

function toggle(state: FlowState, step: ApprovalStep, optionId: string): FlowState {
	const current = answerFor(state.answers, step.id);
	const held = current.optionIds.includes(optionId);
	const hatch = freeformOption(step);

	let optionIds: string[];
	if (step.kind === "single") {
		optionIds = held ? [] : [optionId];
	} else if (held) {
		optionIds = current.optionIds.filter((id) => id !== optionId);
	} else {
		const next = new Set([...current.optionIds, optionId]);
		optionIds = step.options.filter((option) => next.has(option.id)).map((o) => o.id);
	}

	const answer: ApprovalAnswer = { ...current, optionIds };

	return {
		...state,
		answers: { ...state.answers, [step.id]: answer },
		error: state.error && optionIds.length > 0 ? null : state.error,
		...(hatch && optionId !== hatch.id && step.kind === "single" ? { error: null } : {}),
	};
}

function reducer(state: FlowState, action: FlowAction): FlowState {
	switch (action.type) {
		case "toggle":
			return toggle(state, action.step, action.optionId);

		case "other": {
			const current = answerFor(state.answers, action.stepId);
			return {
				...state,
				answers: {
					...state.answers,
					[action.stepId]: { ...current, other: action.value },
				},
				error: action.value.trim() ? null : state.error,
			};
		}

		case "advance":
			if (action.error) {
				return { ...state, error: action.error, rejected: state.rejected + 1 };
			}
			return {
				...state,
				error: null,
				direction: 1,
				index: action.last ? state.index : state.index + 1,
				submitted: action.last ? true : state.submitted,
			};

		case "back":
			if (state.index === 0) return state;
			return { ...state, index: state.index - 1, direction: -1, error: null };

		case "edit":
			return {
				...state,
				index: action.index,
				direction: action.index > state.index ? 1 : -1,
				error: null,
				submitted: false,
			};

		case "reset":
			return INITIAL;

		default:
			return state;
	}
}

export function useApprovalFlow(steps: ApprovalStep[], words: ApprovalStrings) {
	const [state, dispatch] = useReducer(reducer, INITIAL);

	const index = Math.min(state.index, Math.max(0, steps.length - 1));
	const step = steps[index];
	const answer = step ? answerFor(state.answers, step.id) : undefined;
	const last = index === steps.length - 1;

	const passes = useMemo(
		() => (step && answer ? validateStep(answer, step, words) === null : true),
		[step, answer, words],
	);

	const next = useCallback(() => {
		if (!step || !answer) return;
		dispatch({ type: "advance", error: validateStep(answer, step, words), last });
	}, [step, answer, last, words]);

	const toggleOption = useCallback(
		(optionId: string) => {
			if (!step) return;
			dispatch({ type: "toggle", step, optionId });
		},
		[step],
	);

	const setOther = useCallback(
		(value: string) => {
			if (!step) return;
			dispatch({ type: "other", stepId: step.id, value });
		},
		[step],
	);

	const back = useCallback(() => dispatch({ type: "back" }), []);
	const edit = useCallback((to: number) => dispatch({ type: "edit", index: to }), []);
	const reset = useCallback(() => dispatch({ type: "reset" }), []);

	return {
		index,
		step,
		answer,
		answers: state.answers,
		error: state.error,
		rejected: state.rejected,
		direction: state.direction,
		submitted: state.submitted,
		last,
		passes,
		decided: steps.slice(0, index),
		toggleOption,
		setOther,
		next,
		back,
		edit,
		reset,
	};
}
