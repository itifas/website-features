# Contact form

A contact form that sends each message to your email. A small Cloudflare Worker checks it on the server, so your keys and the inbox that receives the messages are never in the page.

**What visitors see:** hints as they type, suggestions for common typos in email addresses, a character counter, and a clear message when something is wrong.

**What stops spam:** Cloudflare Turnstile (normally invisible), a hidden trap field, a limit per minute, a limit per day, and strict checks on every field.

## What you need

- [Node.js](https://nodejs.org) 22 or newer
- A [Cloudflare](https://www.cloudflare.com) account, for the Worker and Turnstile
- A [Resend](https://resend.com) account, with your own domain verified in it

## Try it on your computer

1. Copy `dev.vars.example` to a new file named `.dev.vars`.
2. In this folder, run `npx wrangler dev` and open the address it prints.

No email is sent with these test values. When you press Send you see "The message could not be sent right now", because the test key is not a real one.

To run the 65 automatic tests, which send nothing:

```sh
node test-contact.mjs
```

## Put it on your site

1. **Settings.** In `wrangler.jsonc`, change the `name` and the four values under `vars`. In `SITE_HOSTS` list every address people use, including a `workers.dev` one if you use it.
2. **Turnstile.** In the Cloudflare dashboard, create a Turnstile widget for the same addresses. Put its **site key** in `data-sitekey` in `public/index.html`.
3. **Your page.** Copy the form from `public/index.html` into your page, with `contact-form.css` and `contact-form.js`. Change `data-email` and the privacy text. Put your site's files in `public/`.
4. **Secrets.** In Resend, create an API key that can only send. Then run these two, and paste each key when asked:

   ```sh
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put TURNSTILE_SECRET_KEY
   ```

5. **Publish** with `npx wrangler deploy`.
6. Send yourself a message from the live page.

> **Keep the two secrets out of your files.** Don't put them in `wrangler.jsonc`, in the page or in a commit. The Turnstile *site key* is public. The *secret key* is not.

## What to change

| What | Where |
|---|---|
| Colours | The top of `contact-form.css` |
| Longest name, email and message, and how many links | `LIMITS` in `worker.js`. Change `maxlength` in the page too. |
| Messages per minute | `ratelimits` in `wrangler.jsonc` |
| Messages per day (10 per visitor, 60 in total) | `DAILY_LIMIT_PER_IP` and `DAILY_LIMIT_SITE` in `worker.js` |
| Rules for names | `NAME_ALLOWED` in both `worker.js` and `contact-form.js`. Keep them the same. |

## If something goes wrong

Look at the Worker's logs in the Cloudflare dashboard, or run `npx wrangler tail`. Every line about the form starts with `contact:`.

| The visitor sees | Usual reason |
|---|---|
| "The contact form is not available right now." | A secret or a value under `vars` is missing |
| "This form only accepts messages from the website." | The address is missing from `SITE_HOSTS` |
| "The spam check didn't pass." | The site key and the secret are from different widgets, or the address is missing from `SITE_HOSTS` |
| "The spam check couldn't load." | The visitor's browser blocked Cloudflare, or your Content Security Policy does. See `public/_headers` for the lines it needs. |
| "The message could not be sent right now." | Resend refused it. The log says why, often a domain that is not verified. |

## Privacy

Messages are not stored by the Worker: they are only emailed to you, through Resend. For the daily limit it keeps a count per visitor under a scrambled (hashed) form of their IP address, and clears it when the first message of a new day arrives. Say in your privacy notice that you use Cloudflare and Resend.
