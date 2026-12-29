# Drop-downs that close themselves

Drop-downs that open smoothly, and close by themselves once you scroll past them. What you are reading stays in the same place while they close.

## Try it

Open `index.html` in your browser, open a drop-down and scroll until it is off the screen. Scroll back: it is closed.

## Add it to your site

1. Copy a `<details class="drop">` block from `index.html` and put your own text in it.
2. Copy `drop-downs.css`, without the example part at the end.
3. Add `<script src="drop-downs.js"></script>` just before `</body>`.
4. If your header stays at the top while the page scrolls, add `data-sticky-header` to it. A drop-down hidden behind it then counts as off screen.

## What to change

| What | Where |
|---|---|
| Line colour | Set `--drop-line` in your CSS |
| How fast it opens | `350ms` in `drop-downs.css` |
| How long it waits after scrolling stops | `250` (milliseconds) in `drop-downs.js` |

## Good to know

- Without JavaScript they still open and close by hand.
- Browsers that don't support the opening animation simply open them at once.
- People who ask their device for less motion get no animation.
- A drop-down stays open while something inside it, such as a link, has the keyboard focus.
