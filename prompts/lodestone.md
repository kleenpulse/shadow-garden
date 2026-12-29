The words and their looks are not in the props table:

- `text` is required. It is the headline, as a plain string.
- `className` goes to the sheet of paper, and the headline inherits the type from there. Set the font, size, weight, tracking, line height and padding with it: `className="p-6 text-7xl font-black leading-none tracking-tight"`. Without a size the headline has the size and weight of the text around it. It stays readable at 16 px, but the bristles of the iron only show from about 40 px on, in a bold weight.
- `as` is the tag of the headline: `h1`, `h2` (the default), `h3` or `p`. Pick the one that fits the outline of my page.
- `children` stand on the paper under the headline, for example a line of text, a link or a button. Links, buttons and fields keep their own press. The paper has its own color in every theme (`paper`, light gray by default), so give this text a dark color.
- `knockLabel` is the name of the invisible button that lets the keyboard use the piece. Translate it with the rest of my page. An empty string takes the button away.

A full example:

```tsx
<Lodestone text="Drawn to the dark" as="h1" className="p-6 text-7xl font-black leading-none">
  <a href="/start" className="mt-6 inline-block text-lg text-neutral-900 underline">Start here</a>
</Lodestone>
```

The sheet fills a parent that has a height. In a parent without a height it does not collapse: it is as high as its text, its children and its padding, so give it some padding or a `min-h-*` class for the filings around the word.

The iron copies the headline as the browser lays it out, in any language and direction. Put the right `lang` on the page or on a parent, because the shapes of Japanese and Chinese signs and the capitals of Turkish and Greek depend on it. A few styles cannot be copied: automatic hyphens, underlines, vertical writing, `font-variation-settings` and `font-feature-settings`. So set the weight with a `font-*` weight class and not with a `wght` setting. In Safari small caps and `font-stretch` cannot be copied either.
