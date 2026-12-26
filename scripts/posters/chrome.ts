import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Params = Record<string, unknown>;
type Reply = { result?: never; error?: { message: string } };
type CdpEvent = { method: string; params: never; sessionId?: string };

const REPLY_MS = 60_000;

const CHROME_PATHS = [
	"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
	"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
	"/usr/bin/google-chrome",
	"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

const FLAGS = [
	"--headless=new",
	"--disable-background-networking",
	"--disable-component-update",
	"--disable-sync",
	"--disable-features=OptimizationHints,OptimizationGuideModelDownloading",
	"--remote-debugging-port=0",
	"--no-first-run",
	"--no-default-browser-check",
	"--enable-gpu",
	"--ignore-gpu-blocklist",
	"--force-color-profile=srgb",
	"--hide-scrollbars",
	"--mute-audio",
	"--disable-background-timer-throttling",
	"--disable-backgrounding-occluded-windows",
	"--disable-renderer-backgrounding",
];

async function debugUrl(profile: string): Promise<string> {
	const file = join(profile, "DevToolsActivePort");
	for (let i = 0; i < 100; i++) {
		if (existsSync(file)) {
			const [port, path] = readFileSync(file, "utf8").trim().split("\n");
			if (port && path) return `ws://127.0.0.1:${port}${path}`;
		}
		await Bun.sleep(100);
	}
	throw new Error("Chrome did not open its debug port");
}

export async function openChrome() {
	const binary = process.env.CHROME_PATH ?? CHROME_PATHS.find(existsSync);
	if (!binary) throw new Error("No Chrome found. Set CHROME_PATH.");

	const profile = join(tmpdir(), `motion-garden-posters-${process.pid}`);
	const child = Bun.spawn(
		[binary, ...FLAGS, `--user-data-dir=${profile}`, "about:blank"],
		{ stdout: "ignore", stderr: "ignore" },
	);
	const socket = new WebSocket(await debugUrl(profile));
	await new Promise((resolve, reject) => {
		socket.onopen = resolve;
		socket.onerror = reject;
	});

	const waiting = new Map<number, (reply: Reply) => void>();
	const listeners = new Set<(event: CdpEvent) => void>();
	let lastId = 0;

	socket.onmessage = ({ data }) => {
		const message = JSON.parse(String(data));
		if (message.id) {
			waiting.get(message.id)?.(message);
			waiting.delete(message.id);
		} else for (const listener of listeners) listener(message);
	};

	const send = <T>(method: string, params: Params = {}, sessionId?: string) =>
		new Promise<T>((resolve, reject) => {
			const id = ++lastId;
			const timer = setTimeout(() => {
				waiting.delete(id);
				reject(new Error(`${method} got no reply`));
			}, REPLY_MS);
			waiting.set(id, ({ result, error }) => {
				clearTimeout(timer);
				if (error) reject(new Error(`${method}: ${error.message}`));
				else resolve(result as T);
			});
			socket.send(JSON.stringify({ id, method, params, sessionId }));
		});

	const openPage = async (width: number, height: number) => {
		const { browserContextId } = await send<{ browserContextId: string }>(
			"Target.createBrowserContext",
		);
		const { targetId } = await send<{ targetId: string }>(
			"Target.createTarget",
			{ url: "about:blank", newWindow: true, width, height, browserContextId },
		);
		const { sessionId } = await send<{ sessionId: string }>(
			"Target.attachToTarget",
			{ targetId, flatten: true },
		);
		const page = {
			send: <T = unknown>(method: string, params?: Params) =>
				send<T>(method, params, sessionId),
			on: (method: string, run: (params: never) => void) => {
				const listener = (event: CdpEvent) => {
					if (event.sessionId === sessionId && event.method === method)
						run(event.params);
				};
				listeners.add(listener);
				return () => listeners.delete(listener);
			},
			evaluate: async <T>(expression: string): Promise<T> => {
				const { result, exceptionDetails } = await page.send<{
					result: { value: T };
					exceptionDetails?: {
						text: string;
						exception?: { description?: string };
					};
				}>("Runtime.evaluate", {
					expression,
					returnByValue: true,
					awaitPromise: true,
				});
				if (exceptionDetails)
					throw new Error(
						exceptionDetails.exception?.description ?? exceptionDetails.text,
					);
				return result.value;
			},
		};
		await Promise.all(
			["Page", "Runtime", "Network"].map((domain) =>
				page.send(`${domain}.enable`),
			),
		);
		return page;
	};

	const close = async () => {
		await send("Browser.close").catch(() => child.kill());
		await child.exited;
		for (let tries = 0; existsSync(profile) && tries < 30; tries++) {
			try {
				rmSync(profile, { recursive: true, force: true });
			} catch {
				await Bun.sleep(100);
			}
		}
		if (existsSync(profile)) console.warn(`Left behind: ${profile}`);
	};

	return { openPage, close };
}

export type ChromePage = Awaited<
	ReturnType<Awaited<ReturnType<typeof openChrome>>["openPage"]>
>;
