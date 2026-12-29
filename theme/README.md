# Light and dark theme

A round button that switches between light and dark. New visitors get the setting of their phone or computer. After they press the button, their choice is remembered.

## Try it

Open `index.html` in your browser and press the button.

## Add it to your site

1. **Head script.** Copy the `<script>` from the `<head>` of `index.html` into the `<head>` of every page, above your stylesheet. It has to stay inline there, or the page can flash the wrong colours while loading.
2. **Colours.** Copy parts 1 and 2 of `theme.css`. Change the colours, and use them in your own CSS as `var(--page)`, `var(--text)` and so on.
3. **Button.** Copy the `<button class="theme">` where you want it.
4. **Script.** Add `<script src="theme.js"></script>` just before `</body>`.

## What to change

| What | Where |
|---|---|
| The colours | The top of `theme.css`. The dark set is written twice: keep both the same. |
| The colour of the browser bar on phones | Nothing to do: it follows `--page`. Keep the `<meta name="theme-color">` line in the `<head>`. |
| The name the choice is saved under | `site-theme`, in the head script and in `theme.js`. Use the same name in both. |

## Good to know

- Without JavaScript the page follows the system setting, and the button is hidden.
- If your site has a Content Security Policy, it blocks inline scripts until you allow this one by its hash. The [site check](../site-check/README.md) can write the hash for you.
- The choice is saved only in the visitor's browser (`localStorage`). Nothing is sent anywhere.
