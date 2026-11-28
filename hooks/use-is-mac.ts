"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getSnapshot = () => /mac/i.test(navigator.platform || navigator.userAgent);
const getServerSnapshot = () => false;

export function useIsMac(): boolean {
	return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
