import { afterAll, beforeEach, expect, mock, test } from "bun:test";

const usage = { counted: 0, refunded: 0 };

mock.module("@/lib/agent/free-tier-server", () => ({
	FREE_MODEL: "subq-savant-1.4",
	PROMPTS: { front: "system", all: ["system"], tools: [] },
	countCall: async () => {
		usage.counted++;
		return "ok";
	},
	refundCall: async () => {
		usage.refunded++;
	},
	freeTierKey: () => "test-key",
	sameOrigin: () => true,
	today: () => "2026-01-01",
	visitorId: () => "visitor",
}));

const { POST } = await import("@/app/api/agent/llm/chat/completions/route");
const realFetch = globalThis.fetch;

function provider(answer: (init: RequestInit) => Promise<Response>): void {
	globalThis.fetch = Object.assign((_url: unknown, init?: RequestInit) => answer(init ?? {}), {
		preconnect: realFetch.preconnect,
	});
}

function ask(signal?: AbortSignal): Promise<Response> {
	return POST(
		new Request("http://localhost/api/agent/llm/chat/completions", {
			method: "POST",
			signal,
			body: JSON.stringify({
				messages: [
					{ role: "system", content: "system" },
					{ role: "user", content: "hello" },
				],
			}),
		}),
	);
}

beforeEach(() => {
	usage.counted = 0;
	usage.refunded = 0;
});

afterAll(() => {
	globalThis.fetch = realFetch;
});

test("an answered call stays counted", async () => {
	provider(async () => new Response("data: [DONE]\n\n"));
	expect((await ask()).status).toBe(200);
	expect(usage).toEqual({ counted: 1, refunded: 0 });
});

test("a call the visitor aborts before the provider answers stays counted", async () => {
	const visitor = new AbortController();
	provider(
		(init) =>
			new Promise((_resolve, reject) => {
				init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
				visitor.abort();
			}),
	);
	await ask(visitor.signal);
	expect(usage).toEqual({ counted: 1, refunded: 0 });
});

test("a call that never reaches the provider is refunded", async () => {
	provider(async () => {
		throw new TypeError("fetch failed");
	});
	expect((await ask()).status).toBe(502);
	expect(usage).toEqual({ counted: 1, refunded: 1 });
});

test("a call the provider refuses is refunded", async () => {
	provider(async () => new Response("no", { status: 500 }));
	expect((await ask()).status).toBe(502);
	expect(usage).toEqual({ counted: 1, refunded: 1 });
});
