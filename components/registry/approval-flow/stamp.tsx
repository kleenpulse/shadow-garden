import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

const WIDE = 330;
const HIGH = 135;

let painted = "";

function inkGrain() {
	if (painted) return painted;
	const [dots, sheet] = [0, 1].map(() => Object.assign(document.createElement("canvas"), { width: WIDE, height: HIGH }).getContext("2d", { willReadFrequently: true }));
	if (!dots || !sheet) return "";
	const grain = dots.createImageData(160, 104);
	let seed = 7;
	for (let i = 3; i < grain.data.length; i += 4) {
		seed = (seed * 16807) % 2147483647;
		grain.data[i] = (seed >> 8) & 255;
	}
	dots.putImageData(grain, 0, 0);
	sheet.globalCompositeOperation = "lighter";
	for (const [share, wide, high] of [[0.36, 20, 13], [0.27, 40, 26], [0.21, 80, 52], [0.16, 160, 104]]) {
		sheet.globalAlpha = share;
		sheet.drawImage(dots.canvas, 0, 0, wide, high, 0, 0, WIDE, HIGH);
	}
	const ink = sheet.getImageData(0, 0, WIDE, HIGH);
	for (let i = 3; i < ink.data.length; i += 4) ink.data[i] = 1300 - 7 * ink.data[i];
	sheet.putImageData(ink, 0, 0);
	return (painted = sheet.canvas.toDataURL());
}

export default function Stamp({ text, isBadge, isStill }: { text: string; isBadge: boolean; isStill: boolean }) {
	const [grain, setGrain] = useState("none");

	useEffect(() => {
		const picture = new Image();
		picture.onload = () => setGrain(`url(${picture.src})`);
		picture.src = inkGrain();
		return () => {
			picture.onload = null;
		};
	}, []);

	return (
		<motion.span
			aria-hidden="true"
			initial={isStill ? false : { opacity: 0, scale: 2.4, rotate: -26 }}
			animate={{ opacity: 1, scale: 1, rotate: -8 }}
			exit={{ opacity: 0, scale: 1.25, transition: { duration: isStill ? 0 : 0.18 } }}
			transition={isStill ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 27, delay: 0.32, opacity: { duration: 0.12, delay: 0.32 } }}
			style={{ maskImage: grain, maskSize: "100% 100%" }}
			className={cn("pointer-events-none absolute end-[80%] top-1.5 p-1.5 text-(--stamp)", isBadge ? "@xl:top-2 @xl:end-[90%] @3xl:end-[94%]" : "@xl:top-auto @xl:end-[62%] @xl:bottom-0")}
		>
			<span className={cn("-m-1 block rounded-xl border-6 border-double border-current px-2 text-base leading-tight font-black tracking-wide whitespace-nowrap uppercase", isBadge ? "@xl:text-lg @3xl:border-8 @3xl:text-[1.6rem]" : "@xl:border-8 @xl:text-2xl")}>
				{text}
			</span>
		</motion.span>
	);
}
