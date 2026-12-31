"use client";

import { useState } from "react";
import { CloudFog, Clock, Lamp, Link2, Moon, Palette, Sun, Sunrise, Sunset, Undo2 } from "lucide-react";
import { useIsMac } from "@/hooks/use-is-mac";
import type { PreviewProps } from "@/lib/registry/types";
import CommandPalette, { type CommandDef, type CommandGroupDef, type Hotkey } from "./command-palette";
import { Garden, type Hour } from "./command-palette-preview-garden";

const HOURS: { hour: Hour; label: string; icon: CommandDef["icon"]; keywords: string[] }[] = [
	{ hour: "dawn", label: "Dawn", icon: Sunrise, keywords: ["morning", "early"] },
	{ hour: "noon", label: "Noon", icon: Sun, keywords: ["day", "light"] },
	{ hour: "dusk", label: "Dusk", icon: Sunset, keywords: ["evening", "sunset"] },
	{ hour: "midnight", label: "Midnight", icon: Moon, keywords: ["night", "dark"] },
];
const GLASS = [
	{ label: "Amethyst", color: "#a855f7" },
	{ label: "Ember", color: "#f97316" },
	{ label: "Jade", color: "#10b981" },
	{ label: "Glacier", color: "#38bdf8" },
];

export default function CommandPalettePreview({ values, reducedMotion }: PreviewProps) {
	const isMac = useIsMac();
	const hotkey = values.hotkey as Hotkey;
	const [open, setOpen] = useState(true);
	const [isAsked, setIsAsked] = useState(false);
	const [garden, setGarden] = useState<{ hour: Hour; isLit: boolean; isFoggy: boolean }>({ hour: "dusk", isLit: true, isFoggy: false });
	const [tried, setTried] = useState<Hour | null>(null);
	const [color, setColor] = useState<string | null>(null);

	const groups: CommandGroupDef[] = [
		{
			id: "hour",
			heading: "Set the hour",
			commands: HOURS.map(({ hour, ...command }) => ({ ...command, id: hour, active: garden.hour === hour, onRun: () => setGarden((all) => ({ ...all, hour })) })),
		},
		{
			id: "garden",
			heading: "Garden",
			commands: [
				{ id: "lamps", label: garden.isLit ? "Put out the lanterns" : "Light the lanterns", icon: Lamp, keywords: ["lamp", "light", "dark"], hint: "L", onRun: () => setGarden((all) => ({ ...all, isLit: !all.isLit })) },
				{ id: "fog", label: garden.isFoggy ? "Clear the fog" : "Call the fog", icon: CloudFog, keywords: ["mist", "weather"], hint: "F", onRun: () => setGarden((all) => ({ ...all, isFoggy: !all.isFoggy })) },
				{ id: "glass", label: "Change the glass", icon: Palette, keywords: ["color", "accent", "theme"], commands: GLASS.map((one) => ({ id: one.color, label: one.label, icon: Palette, active: (color ?? values.accentColor) === one.color, onRun: () => setColor(one.color) })) },
			],
		},
		{
			id: "always",
			heading: "Always here",
			pinned: true,
			commands: [
				{ id: "reset", label: "Start again", icon: Undo2, onRun: () => { setGarden({ hour: "dusk", isLit: true, isFoggy: false }); setColor(null); } },
				{ id: "clock", label: "My clock", icon: Clock, onRun: () => setGarden((all) => ({ ...all, hour: HOURS[Math.floor((((new Date().getHours() + 20) % 24) / 24) * 4)].hour })) },
				{ id: "copy", label: "Copy link", icon: Link2, onRun: () => navigator.clipboard?.writeText(window.location.href) },
			],
		},
	];

	const label = hotkey === "/" ? "/" : hotkey === "cmd+k" && isMac ? "⌘ K" : "Ctrl K";
	return (
		<div className="absolute inset-0 overflow-clip">
			<Garden hour={tried ?? garden.hour} isLit={garden.isLit} isFoggy={garden.isFoggy} />
			<button type="button" inert={open} onClick={() => setOpen(true)} className="absolute bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-[#14151bcc] px-4 py-2 text-sm text-[#f1f2f7] transition-opacity duration-150 inert:opacity-0 hover:bg-[#14151b]">
				Open the palette
				<kbd className="rounded-[0.3125rem] bg-white/15 px-1.5 py-0.5 font-sans text-xs [@media(pointer:coarse)]:hidden">{label}</kbd>
			</button>
			<CommandPalette
				open={open}
				onOpenChange={(next) => {
					setOpen(next);
					setIsAsked(true);
				}}
				groups={groups}
				initialValue={garden.hour}
				onHighlight={(command) => setTried(HOURS.find(({ hour }) => hour === command?.id)?.hour ?? null)}
				hotkey={hotkey}
				loop={values.loop as boolean}
				glass={values.glass as boolean}
				accentColor={color ?? (values.accentColor as string)}
				autoFocus={isAsked}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
