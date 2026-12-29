The words and their looks are not in the props table:

- `text` is required. It is the headline, as a plain string. When it changes, the needle goes on from the first letter that is different.
- `className` goes to the cloth, and the headline inherits the type from there. Set the font, size, weight, tracking, line height and padding with it: `className="px-8 pt-6 pb-16 text-8xl font-bold leading-none"`. Without a size the word grows with the window, from 3.5rem to 14rem. It needs large, bold letters: text under 20 px stays plain text, and so does thin text under 48 px.
- Leave about 3.5rem of padding under the word. The loose thread hangs there, and a visitor pulls it.
- `as` is the tag of the headline: `h1`, `h2` (the default), `h3` or `p`. Pick the one that fits the outline of my page.
- `onSewn` is called each time a text has been sewn, but not after a mend.
- `threadLabel` and `formatProgress` are what a screen reader says about the loose thread, which is a slider. Translate them with the rest of my page, for example ``formatProgress={(percent) => `${percent} percent sewn`}``.

A full example:

```tsx
<Stitch text="Made by hand" as="h1" className="px-8 pt-6 pb-16 text-8xl font-bold leading-none" />
```

The cloth fills a parent that has a height. In a parent without a height it does not collapse: it is as high as its text and its padding. The cloth is always there, in the color of `cloth`, and it takes no children. Put other text beside it, not on it.

The thread copies the headline as the browser lays it out, in any language and direction. Put the right `lang` on the page or on a parent, because the capitals of Turkish, Azerbaijani, Lithuanian and Greek depend on it. A canvas knows no font features and no variation settings, so the headline switches them off. Set the weight with a `font-*` weight class and not with a `wght` setting.
