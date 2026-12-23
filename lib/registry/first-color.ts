import type { ColorProp, ComponentEntry } from "./types";

export function firstColor(entry: ComponentEntry): string | undefined {
	return entry.props.find((prop): prop is ColorProp => prop.kind === "color")
		?.default;
}
