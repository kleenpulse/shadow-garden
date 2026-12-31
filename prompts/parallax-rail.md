These props are not in the props table:

- `layers` are the planes, from the back to the front. The last one is the rail: your own content in one row, at its natural width. The others are scenery. Screen readers skip them, and clicks go through them. Each plane is as high as the section and as wide as its pace needs, so a child with `size-full` fills it. A drawing that must not be stretched needs a width of several screens.
- `near` is one more plane, in front of the rail and faster than it. It passes over your content, so keep it narrow or low. With reduced motion it is left out, because it would hide what stands behind it.
- `className` goes on the outer element. Its height decides how long the walk takes: `h-[400vh]` is three screens of scrolling. Without a height, the section is as long as the walk, one pixel down for one pixel sideways. The page below then moves down once, when the script starts.
- `onTravel(share, speed)` is called for every frame in which the rail moved. `share` goes from 0 to 1. `speed` is in pixels per second, and below 0 on the way back. It is not called when the section appears. Write a style with it, or set a state that rarely changes, such as the number of the current stop.
- `pinHeight` is the height of the section while it stands still, `"100svh"` by default. Inside a box that scrolls it always has the height of that box.
- `scrollContainerRef` is the box that scrolls, if it is not the page.
- `label` names the rail for screen readers.
- `reducedMotion` turns the section into a plain row that people scroll sideways themselves. The planes stand still.

No parent of the section may have `overflow-hidden` or `overflow-auto`, except the box in `scrollContainerRef`. Otherwise it cannot stay in place. `overflow-clip` is fine.

Links and buttons can stand anywhere on the rail. When somebody reaches one with Tab that is not in view, the section goes there.

```tsx
"use client";

import { useRef } from "react";
import ParallaxRail from "@/components/registry/parallax-rail/parallax-rail";

const STOPS = [
  { time: "04:00", title: "Flour", text: "Two sacks of rye, one of spelt.", href: "/bakery/flour" },
  { time: "04:40", title: "Dough", text: "It rests longer than we do.", href: "/bakery/dough" },
  { time: "06:15", title: "Oven", text: "Forty loaves at 250 degrees.", href: "/bakery/oven" },
  { time: "07:00", title: "Door", text: "The first loaf is still warm.", href: "/bakery/shop" },
];

function Hills({ color, line }: { color: string; line: string }) {
  return (
    <svg viewBox="0 0 800 100" preserveAspectRatio="none" className="size-full">
      <path d={line} fill={color} />
    </svg>
  );
}

export function BakeryMorning() {
  const sun = useRef<HTMLDivElement>(null);

  return (
    <ParallaxRail
      label="A morning in the bakery"
      className="h-[400vh] bg-linear-to-b from-indigo-950 via-rose-500 to-amber-300 text-white"
      depthSpread={0.8}
      layers={[
        <div key="sun" ref={sun} className="mt-[60vh] ml-[55vw] size-40 rounded-full bg-amber-200" />,
        <Hills key="far" color="#5b2a6b" line="M0 100V60Q60 40 130 58T270 50T400 60T560 48T690 60T800 50V100Z" />,
        <Hills key="near" color="#2c1a45" line="M0 100V80Q50 68 110 78T230 74T350 82T480 72T610 80T720 74T800 80V100Z" />,
        <ol key="stops" className="flex h-full items-end gap-[24vw] px-[16vw] pb-[10vh]">
          {STOPS.map(({ time, title, text, href }) => (
            <li key={title} className="w-80">
              <a href={href}>
                <p className="text-xl">{time}</p>
                <h3 className="my-2 text-7xl font-black">{title}</h3>
                <p className="text-xl">{text}</p>
              </a>
            </li>
          ))}
        </ol>,
      ]}
      near={<div className="ml-[150vw] h-full w-14 bg-[#150c24]" />}
      onTravel={(share) => {
        if (sun.current) sun.current.style.translate = `0 ${-60 * share}vh`;
      }}
    />
  );
}
```
