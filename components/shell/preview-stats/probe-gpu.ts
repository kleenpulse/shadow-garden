let cached: string | null | undefined;

export function cleanRenderer(raw: string): string {
	const inner = /^ANGLE \((.*)\)$/.exec(raw)?.[1];
	if (!inner) return raw.trim();
	const parts = inner.split(", ");
	const device =
		parts.length > 2 ? parts.slice(1, -1).join(", ") : (parts[1] ?? inner);
	return device
		.replace(/\s*\(0x[0-9a-f]+\).*$/i, "")
		.replace(/\s+Direct3D.*$/i, "")
		.replace(/^ANGLE \w+ Renderer:\s*/i, "")
		.trim();
}

export function probeGpu(): string | null {
	if (cached !== undefined) return cached;
	cached = null;
	try {
		const gl = document.createElement("canvas").getContext("webgl");
		if (!gl) return cached;
		const info = gl.getExtension("WEBGL_debug_renderer_info");
		const raw: unknown = gl.getParameter(
			info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
		);
		if (typeof raw === "string" && raw.length > 0) cached = cleanRenderer(raw);
		gl.getExtension("WEBGL_lose_context")?.loseContext();
	} catch {
		cached = null;
	}
	return cached;
}
