These props are not in the props table:

- `text` is a word or two on the floor of the pool, laid in light tiles. Its letters come from the font of the element, so set the font family, the weight and the letter spacing with `className`. A heavy, simple font reads best. Several words break into up to four lines. Without `text` the floor is plain. The word is part of the picture and screen readers do not hear it, so say it in the page as well if it matters.
- `label` tells screen readers what this is and which keys work. Translate it with the rest of my page. Pass an empty `label` if the pool is only decoration, for example behind a headline: screen readers and the Tab key then skip it. Otherwise a press gives the pool the focus, and then Space and the arrow keys act on the water and no longer scroll the page.
- `paused` stops the water and leaves all keys to the page. `reducedMotion` shows one still picture of it that does not answer to the pointer or to keys. It has no tab stop then, and screen readers hear "Pool of water". If you pass a `label`, they hear that one, so do not name any keys in it while `reducedMotion` is on.
- `fallbackSrc` is the address of a picture for browsers without WebGL 2. Without it they see a still, tiled floor in the color of the pool.
- `className` goes on the outer element.

The pool fills its parent, so give the parent a height. Waves follow the pointer under everything that lies over the water. A press only drops a stone where it reaches the water, so give text over the pool `pointer-events-none`:

```tsx
import RippleField from "@/components/registry/ripple-field/ripple-field";

export function Pool() {
  return (
    <section className="relative h-[70vh] w-full">
      <h1 className="sr-only">Summer</h1>
      <RippleField text="Summer" label="" ringColor="#ffc53d" className="font-sans font-extrabold" />
      <p className="pointer-events-none absolute bottom-6 left-6 text-2xl font-semibold text-white">Open until nine</p>
    </section>
  );
}
```

On a phone a finger that moves up or down scrolls the page, one that moves sideways makes waves, and a tap drops a stone. The ring can be dragged in every direction. The keyboard works too: Enter or Space drops a stone, and the arrow keys push the ring.
