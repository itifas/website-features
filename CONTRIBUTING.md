# Contributing

Bug reports, questions and small fixes are welcome.

- **Something doesn't work, or you have an idea:** [open an issue](https://github.com/itifas/website-features/issues/new/choose).
- **A security problem:** [report it privately](SECURITY.md).

## Sending a fix

1. Open an issue first if the change is more than a small fix.
2. Fork the repository and make your change. Keep it to one feature.
3. Run the checks for the part you changed:

   ```sh
   node contact-form/test-contact.mjs
   node site-check/check-site.mjs site-check/example
   ```

   The first should end with "0 failed". The second should list 3 problems, because its example has mistakes on purpose.
4. For the theme, the drop-downs and the form, open the example page and look at it on a wide and a narrow window, in light and dark.
5. Open a pull request that says what changed and how you tested it. GitHub runs the tests on it.

## Keeping it simple

- Plain HTML, CSS and JavaScript, with no framework, no build step and no packages.
- Each folder must keep working without the others.
- If something changes for the reader, update the guide in that folder too.

By sending a change you agree that it is shared under the [MIT licence](LICENSE).
