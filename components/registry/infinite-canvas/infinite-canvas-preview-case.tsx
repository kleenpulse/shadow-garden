import type { ReactNode } from "react";
import type { CanvasLink, InfiniteCanvasNode } from "./infinite-canvas";

function Photo({ box, caption, children }: { box: string; caption: string; children: ReactNode }) {
	return (
		<figure className="rounded-[2px] bg-[#f3eddd] p-2.5 pb-2 text-[#2a2420] dark:bg-[#dcd3bf]">
			<svg viewBox={box} className="block w-full">
				{children}
			</svg>
			<figcaption className="pt-2 text-[13px]">{caption}</figcaption>
		</figure>
	);
}

const Gate = () => (
	<Photo box="0 0 200 140" caption="North gate, 2:14. Lamp still out.">
		<path fill="#26304a" d="M0 0h200v140H0z" />
		<path fill="#34415f" d="M0 74q50-22 100-10t100-14v90H0z" />
		<circle cx="152" cy="32" r="14" fill="#ece2c2" />
		<circle cx="146" cy="29" r="12" fill="#26304a" />
		<path fill="#10141f" d="M36 140V52l4-6h4v-6h6v6h6v-6h6v6h4l4 6v18h60V52l4-6h4v-6h6v6h6v-6h6v6h4l4 6v88h-52v-28a16 16 0 0 0-32 0v28z" />
		<path stroke="#3d4a69" strokeWidth="1.4" d="M88 140v-28M94 140v-36M100 140v-38M106 140v-36M112 140v-28M86 122h28" />
		<path fill="#e7b45c" d="M52 66h5v9h-5z" />
		<path fill="#4b5876" d="M143 66h5v9h-5z" />
		<path fill="#ece2c2" d="M20 22h1.4v1.4H20zM62 14h1.4v1.4H62zM104 26h1.4v1.4H104zM84 8h1.4v1.4H84zM186 58h1.4v1.4H186z" />
	</Photo>
);

const Courier = () => (
	<Photo box="0 0 160 180" caption="Seen three nights in a row">
		<path fill="#a8946f" d="M0 0h160v180H0z" />
		<path fill="#8f7c5b" d="M0 0h52v180H0zM118 0h42v180h-42z" />
		<path fill="#6f5f45" d="M18 0h4v180h-4zM138 0h4v180h-4z" />
		<path fill="#1d1a1c" d="M80 34c26 0 34 22 34 44 0 14 6 20 18 30 12 11 18 34 20 72H8c2-38 8-61 20-72 12-10 18-16 18-30 0-22 8-44 34-44z" />
		<path fill="#3a3233" d="M80 48c17 0 23 15 23 30 0 17-10 32-23 32S57 95 57 78c0-15 6-30 23-30z" />
		<path fill="#0e0c0e" d="M80 52c15 0 20 12 20 25 0 5-1 9-3 13-5-9-11-12-17-12s-12 3-17 12c-2-4-3-8-3-13 0-13 5-25 20-25z" />
		<path fill="#c9ad86" d="M66 92c4-7 9-9 14-9s10 2 14 9c-3 9-8 14-14 14s-11-5-14-14z" />
		<path stroke="#7d6446" strokeWidth="1.6" fill="none" strokeLinecap="round" d="M74 98q6 3 12 0" />
		<path stroke="#46393a" strokeWidth="2" fill="none" d="M80 116v64M52 122l-10 58M108 122l10 58" />
		<path stroke="#c2263a" strokeWidth="3.4" fill="none" strokeLinecap="round" d="M44 86c-3-34 20-56 42-54 28 2 38 30 32 56-6 24-26 36-44 32-20-4-34-22-28-48" />
	</Photo>
);

const Ticket = () => (
	<svg viewBox="0 0 270 112" className="block w-full text-[#3a1f10]" fill="currentColor">
		<path fill="#d8a468" fillRule="evenodd" d="M3 0h264a3 3 0 0 1 3 3v19a8 8 0 0 0 0 16v12a8 8 0 0 0 0 16v12a8 8 0 0 0 0 16v15a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V94a8 8 0 0 0 0-16V66a8 8 0 0 0 0-16V38a8 8 0 0 0 0-16V3a3 3 0 0 1 3-3zM225 38a8 8 0 1 0 16 0a8 8 0 1 0-16 0z" />
		<path stroke="#3a1f10" strokeOpacity=".45" strokeDasharray="4 4" d="M198 8v96" />
		<path stroke="#3a1f10" strokeOpacity=".45" fill="none" d="M20 40h164M20 84h164" />
		<text x="20" y="29" fontSize="13" fontWeight="600">
			Midgar to Lindwurm
		</text>
		<text x="20" y="72" fontSize="30" fontWeight="700">
			23:40
		</text>
		<text x="116" y="60" fontSize="11">
			Coach 4
		</text>
		<text x="116" y="75" fontSize="11">
			Seat 14
		</text>
		<text x="20" y="99" fontSize="10">
			Paid in coin. No name given.
		</text>
		<text x="233" y="82" fontSize="17" fontWeight="700" textAnchor="middle">
			0713
		</text>
	</svg>
);

const Clipping = () => (
	<article className="rounded-[1px] bg-[#e4ddcb] px-4 pt-6 pb-4 text-[#26221d] dark:bg-[#cfc7b3]">
		<h4 className="border-y border-current/40 py-1 text-[19px] leading-tight font-bold">Third lamp out in a week</h4>
		<p className="pt-2 text-[11px] leading-[1.45]">
			The watch blames the wind. The lamplighter does not. &ldquo;Somebody climbs up and puts them out by hand,&rdquo; he says. All three stood on the road to the north gate.
		</p>
	</article>
);

const Coin = () => (
	<div className="flex flex-col items-center gap-2 text-center">
		<svg viewBox="0 0 120 120" className="w-28">
			<circle cx="62" cy="63" r="54" fill="#14080233" />
			<circle cx="60" cy="60" r="54" fill="#8d7340" />
			<circle cx="59" cy="59" r="52" fill="#b89a58" />
			<circle cx="60" cy="60" r="45" fill="#a58748" />
			<circle cx="60" cy="60" r="41" fill="none" stroke="#7d6535" strokeWidth="1.4" strokeDasharray="1 4.4" strokeLinecap="round" />
			<path fill="#7d6535" d="M24 60q36-34 72 0-36 34-72 0zm36-17a17 17 0 1 0 0 34 17 17 0 0 0 0-34z" fillRule="evenodd" />
			<path fill="#7d6535" d="M60 48l4 9 4-2-2 8 2 7-8 4-8-4 2-7-2-8 4 2z" />
			<path fill="none" stroke="#dcc385" strokeWidth="1.6" d="M25 34a44 44 0 0 1 34-19" strokeLinecap="round" />
		</svg>
		<span>From the well. Nobody has struck these for 300 years.</span>
	</div>
);

const Tasks = () => (
	<fieldset className="flex flex-col gap-2">
		<legend className="pb-1.5 text-[15px] font-semibold">Tonight</legend>
		{["Follow the courier", "Ask who bought the lamps", "Read the letter, keep the seal whole"].map((task, i) => (
			<label key={task} className="flex cursor-pointer items-start gap-2.5">
				<input type="checkbox" defaultChecked={i === 0} className="mt-1 size-3.5 shrink-0 accent-[#8e1f2c]" />
				{task}
			</label>
		))}
	</fieldset>
);

const Harbor = () => (
	<svg viewBox="0 0 300 220" className="block w-full text-[#3b3226]" fill="none" strokeLinecap="round">
		<path fill="#e3d8ba" d="M0 0h300v220H0z" />
		<path fill="#a9bdb4" d="M0 168q40-14 70-6t52 30 80 6 98-34v56H0z" />
		<path stroke="#a9bdb4" strokeWidth="13" d="M236 0q-22 40 2 74t-22 60-30 60" />
		<path stroke="#f3ead2" strokeWidth="7" d="M0 52q70 22 140 6T300 74M96 0q-10 60 8 104t-6 66M0 120q60-18 104-14t96-30 100-32" />
		<path fill="#cdbd94" d="M16 16h32v20H16zM56 12h26v28H56zM112 16h34v26h-34zM158 14h40v22h-40zM20 74h30v24H20zM58 78h32v18H58zM118 76h28v20h-28zM156 70h34v14h-34zM118 114h36v24h-36zM30 128h40v16H30zM262 92h30v28h-30zM258 20h34v30h-34z" />
		<path stroke="#7c6a48" strokeWidth="2" d="M124 190l-8-34M150 200l-4-38M176 196l2-34" />
		<path stroke="#3b3226" strokeOpacity=".16" d="M100 0v220M200 0v220M0 110h300" />
		<path stroke="#c2263a" strokeWidth="4.4" d="M136 158l18 18M154 158l-18 18" />
		<path stroke="#c2263a" strokeWidth="2.2" strokeDasharray="5 6" d="M145 158q-8-40 28-62t24-52" />
		<text x="164" y="176" fontSize="14" fontWeight="600" fill="currentColor">
			Pier 3
		</text>
		<path fill="currentColor" d="M270 146l5 15-5-3-5 3z" />
		<text x="270" y="174" fontSize="11" fontWeight="600" fill="currentColor" textAnchor="middle">
			N
		</text>
	</svg>
);

const Letter = () => (
	<svg viewBox="0 0 230 150" className="block w-full">
		<path fill="#e2d2ad" d="M2 0h226a2 2 0 0 1 2 2v146a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" />
		<path fill="#d6c49b" d="M0 150l92-74h46l92 74z" />
		<path fill="#ecdfc0" d="M0 0h230l-106 88q-9 7-18 0z" />
		<path stroke="#b9a474" strokeWidth="1.4" fill="none" d="M1 1l105 87q9 7 18 0L229 1" />
		<path fill="#6d1620" d="M115 60c9-3 16 3 21 8 8 3 8 12 6 18 2 9-5 15-12 17-6 6-15 5-21 1-9 0-14-7-14-14-5-7-2-15 4-19 3-7 9-11 16-11z" />
		<circle cx="117" cy="83" r="17" fill="#8e1f2c" />
		<path fill="none" stroke="#5b0f19" strokeWidth="2" d="M103 83q14-14 28 0-14 14-28 0zM117 76v14" />
		<path fill="none" stroke="#c25a62" strokeWidth="1.6" strokeLinecap="round" d="M104 73a16 16 0 0 1 10-6" />
	</svg>
);

const Key = () => (
	<svg viewBox="0 0 170 106" className="block w-full">
		<path fill="#f4efe22e" d="M2 0h166a2 2 0 0 1 2 2v102a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" />
		<path fill="#c9b186" fillRule="evenodd" d="M20 32h74l16 14v28L94 88H20a4 4 0 0 1-4-4V36a4 4 0 0 1 4-4zM93 60a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" />
		<path fill="none" stroke="#5d5140" strokeWidth="2" d="M98 60q18-20 30-10" />
		<path fill="none" stroke="#84838b" strokeWidth="5" d="M131 52a9 9 0 1 1-1 0z" />
		<path fill="none" stroke="#84838b" strokeWidth="5" d="M134 71l14 24M143 86l8-5M147 94l8-5" />
		<text x="30" y="58" fontSize="12" fill="#3a2c18">
			Cell
		</text>
		<text x="30" y="80" fontSize="24" fontWeight="700" fill="#3a2c18">
			7
		</text>
		<path fill="#fff" fillOpacity=".13" d="M44 22h30L32 104H2z" />
		<path fill="#fff" fillOpacity=".1" d="M84 22h9l-42 82h-9z" />
		<path fill="#a8323a" d="M2 0h166a2 2 0 0 1 2 2v15H0V2a2 2 0 0 1 2-2z" />
		<path stroke="#fff" strokeOpacity=".4" d="M0 20.5h170M0 23.5h170" />
	</svg>
);

export const NODES: InfiniteCanvasNode[] = [
	{ id: "gate", title: "North gate", x: 48, y: 48, width: 230, isBare: true, content: <Gate /> },
	{ id: "clipping", title: "Dark lamps", x: 336, y: 24, width: 236, isBare: true, content: <Clipping /> },
	{ id: "courier", title: "The courier", x: 648, y: 72, width: 186, isBare: true, content: <Courier /> },
	{ id: "ticket", title: "Night train", x: 912, y: 48, width: 270, isBare: true, content: <Ticket /> },
	{ id: "coin", title: "Old coin", x: 72, y: 336, width: 196, tone: "#efe6cf", content: <Coin /> },
	{ id: "tasks", title: "Tonight", x: 336, y: 264, width: 224, tone: "#f2dc8c", content: <Tasks /> },
	{ id: "letter", title: "Sealed letter", x: 624, y: 408, width: 230, isBare: true, content: <Letter /> },
	{ id: "map", title: "Harbor", x: 912, y: 240, width: 300, isBare: true, content: <Harbor /> },
	{ id: "key", title: "Cell 7", x: 384, y: 492, width: 170, isBare: true, content: <Key /> },
];

export const LINKS: CanvasLink[] = [
	["gate", "clipping"],
	["gate", "coin"],
	["clipping", "courier"],
	["courier", "ticket"],
	["ticket", "map"],
	["courier", "letter"],
	["letter", "map"],
	["coin", "key"],
];
