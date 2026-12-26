# 0028. The words of a hero stand in the HTML

- **Status:** Accepted
- **Date:** 2026-12-26
- **Applies to:** `components/registry/monolith/monolith.tsx`, `components/registry/kusanagi/kusanagi.tsx`, `components/registry/sky-lanterns/sky-lanterns.tsx`, and every hero template that is new or remade

## Context

A hero lets its title, text and button come in when its scene is ready. Monolith, Kusanagi and Sky Lanterns did that by hiding the words until then, with `opacity: 0` as an inline style. A page from a server carried that style in its HTML. So the words were in the page, but nobody could read them until the script had arrived, had run and had drawn a first picture. On a slow phone line that takes seconds. Without a script it never happens, and the visitor sees an empty sky.

## Decision

**On a page from a server the words are there from the first paint, and nothing moves them.** Only a hero that is made in the browser, for example after a click on a link inside an app, lets its words come in.

`useSyncExternalStore(neverChanges, () => false, () => true)` tells the two apart. React uses the third argument on the server and while it takes over the HTML, and the second one when it makes the component in the browser. The first value goes into a `useState`, so it stays what it was when the component appeared. An effect would come too late: by then the words have been painted once, and hiding them again would be a flash.

The frame of thin lines in Kusanagi still draws itself when the scene starts. It holds no words. And when somebody turns `intro` off and on again, the whole entrance plays, words included.

**The scene does not wait for the words, and the words do not wait for the scene.** Until the first picture is there, the words stand on the color of the hero (`backgroundColor`, or the still picture made of gradients), which was chosen so that they can be read on it.

## Consequences

- A first visit has less of an entrance: the words are there, and the scene comes in behind them. That is what we want. A title that can be read half a second after the click is worth more than one that arrives beautifully after two.
- Depth Stage is the exception. Its subtitle and its button are readable at once, but its title stands on the stage behind a closed curtain, and the script lifts the curtain. A screen reader finds the title in the HTML. On paper it is missing in the first half second after the start.
- An entrance that is switched off has to take its delays with it. With reduced motion Monolith named no property for its transition any more, but kept the inline `transition-delay`. The first value of `transition-property` is `all`, so every change waited: when the hero got another size, the title followed half a second later and the note more than a second. The delay is only set while the words can move.
- Test it in two steps. First the HTML alone: render the hero on the server, open that page without any script, and read every word. Then let the script come late and look at every word in every frame while React takes the page over: nothing may fade, move or be made again.
