# Security

## Reporting a problem

If you find a security problem in this code, please [report it privately](https://github.com/itifas/website-features/security/advisories/new). Don't open a public issue for it.

Please include which feature it is about, what an attacker could do, and the steps to reproduce it.

Test only on your own copy, not on iakovostifas.com or on other people's sites.

## Which version gets fixes

Only the [latest release](https://github.com/itifas/website-features/releases/latest). You copy the code into your own site, so fixes don't reach it by themselves: press **Watch**, then **Custom**, then **Releases** on this repository to hear about new versions.

## If you use the contact form

- Keep `RESEND_API_KEY` and `TURNSTILE_SECRET_KEY` as Cloudflare secrets. Never put them in a file you commit.
- If a key was ever published, replace it at the service that gave it to you. Deleting the file is not enough, because it stays in the Git history.
- Give the Resend key permission to send only.
