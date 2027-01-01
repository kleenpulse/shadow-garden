"use client";

import type { PreviewProps } from "@/lib/registry/types";
import InfiniteCanvas from "./infinite-canvas";
import { LINKS, NODES } from "./infinite-canvas-preview-case";

export default function InfiniteCanvasPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="absolute inset-0">
			<InfiniteCanvas
				nodes={NODES}
				links={LINKS}
				friction={values.friction as number}
				zoomSpeed={values.zoomSpeed as number}
				minZoom={values.minZoom as number}
				maxZoom={values.maxZoom as number}
				gridSnap={values.gridSnap as boolean}
				gridSize={values.gridSize as number}
				minimap={values.minimap as boolean}
				backdrop={values.backdrop as "cork" | "dots" | "lines" | "none"}
				threadColor={values.threadColor as string}
				accentColor={values.accentColor as string}
				paused={paused}
				reducedMotion={reducedMotion}
				strings={{ label: "Case board" }}
			/>
		</div>
	);
}
