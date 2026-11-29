"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { usePathname } from "next/navigation";
import { parseAsBoolean, useQueryState } from "nuqs";
import { ASK_PANEL_PARAM, withoutAskPanel } from "@/lib/agent/assistant-host";

export interface AskPanelUrl {
	open: () => void;
	close: () => void;
}

interface NavigateEventLike extends Event {
	navigationType: string;
	destination: { url: string };
}

type NavigationLike = EventTarget;

const parser = parseAsBoolean.withOptions({ shallow: true, scroll: false });

function paramIn(href: string) {
	return new URL(href, window.location.href).searchParams.get(ASK_PANEL_PARAM) === "true";
}

export default function AskPanelParam({
	ref,
	open,
	pageActive,
	onTraverse,
}: {
	ref: Ref<AskPanelUrl>;
	open: boolean;
	pageActive: boolean;
	onTraverse: (open: boolean) => void;
}) {
	const [param, setParam] = useQueryState(ASK_PANEL_PARAM, parser);
	const pathname = usePathname();
	const openedFrom = useRef<string | null>(null);
	const pushing = useRef(false);
	const seen = useRef({ pathname, open });
	const live = useRef({ open: open && !pageActive });

	useEffect(() => {
		live.current = { open: open && !pageActive };
	}, [open, pageActive]);

	useImperativeHandle(
		ref,
		() => ({
			open: () => {
				if (paramIn(window.location.href)) return;
				openedFrom.current = withoutAskPanel(window.location.href);
				pushing.current = true;
				void setParam(true, { history: "push" });
			},
			close: () => {
				const from = openedFrom.current;
				openedFrom.current = null;
				if (!paramIn(window.location.href)) return;
				if (from !== null && from === withoutAskPanel(window.location.href)) window.history.back();
				else void setParam(null, { history: "replace" });
			},
		}),
		[setParam],
	);

	useEffect(() => {
		const traverse = (href: string) => {
			openedFrom.current = null;
			onTraverse(paramIn(href));
		};
		const navigation = (window as Window & { navigation?: NavigationLike }).navigation;
		if (navigation) {
			const onNavigate = (event: Event) => {
				const nav = event as NavigateEventLike;
				if (nav.navigationType === "traverse") traverse(nav.destination.url);
			};
			navigation.addEventListener("navigate", onNavigate);
			return () => navigation.removeEventListener("navigate", onNavigate);
		}
		const onPop = () => traverse(window.location.href);
		window.addEventListener("popstate", onPop, { capture: true });
		return () => window.removeEventListener("popstate", onPop, { capture: true });
	}, [onTraverse]);

	useEffect(() => {
		if (param) onTraverse(true);
	}, [param, onTraverse]);

	useEffect(() => {
		const moved = seen.current.pathname !== pathname;
		const opened = open && !seen.current.open;
		seen.current = { pathname, open };
		if (moved) openedFrom.current = null;
		if (pushing.current) {
			if (param) pushing.current = false;
			return;
		}
		if (!moved && !opened) return;
		window.setTimeout(() => {
			if (!live.current.open || paramIn(window.location.href)) return;
			void setParam(true, { history: "replace" });
		}, 0);
	}, [open, param, pathname, setParam]);

	return null;
}
