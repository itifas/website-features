# 🧩 Website features

[![Tests](https://github.com/itifas/website-features/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/itifas/website-features/actions/workflows/tests.yml)
[![Latest release](https://img.shields.io/github/v/release/itifas/website-features)](https://github.com/itifas/website-features/releases/latest)
[![Seen on: iakovostifas.com](https://img.shields.io/badge/seen%20on-iakovostifas.com-brightgreen)](https://iakovostifas.com)
![HTML, CSS and JavaScript](https://img.shields.io/badge/HTML%20%C2%B7%20CSS%20%C2%B7%20JavaScript-no%20framework-blue)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**Four parts of [iakovostifas.com](https://iakovostifas.com) that you can copy into your own site.** Take one or take them all: each folder works alone, with its own guide, the code and an example page.

| Feature | What you get | You need |
|---|---|---|
| ✉️ [Contact form](#contact-form) | Messages from your site arrive in your email, with spam protection | Cloudflare and Resend accounts, your own domain |
| 🌗 [Light and dark theme](#light-and-dark-theme) | A theme button that remembers the choice | Any website |
| 📂 [Drop-downs that close themselves](#drop-downs-that-close-themselves) | Sections that open smoothly, and close once you scroll past them | Any website |
| ✅ [Site check](#site-check) | A script that finds broken links and other mistakes before you publish | Node.js 18 or newer |

> [!NOTE]
> There is no framework and no build step. For the theme and the drop-downs it is enough to know how to edit an HTML file. The contact form also needs a small server part, and its guide takes you through it.

## How to use one

```mermaid
flowchart LR
    A["⬇️ Download"] --> B["👀 Open the<br/>example page"]
    B --> C["📋 Copy the code<br/>to your site"]
    C --> D["🎨 Change colours<br/>and text"]
    D --> E(["🚀 Publish"])
```

1. **Download** the [latest release](https://github.com/itifas/website-features/releases/latest): choose **Source code (zip)**. Or use Git:

   ```sh
   git clone https://github.com/itifas/website-features.git
   ```

2. **Open the folder** of the feature you want and try its example.
3. **Follow its guide.** It says what to copy, where to put it and what to change.

## The features

### Contact form

Visitors get hints as they type, and suggestions for common typos in email addresses. You get their message by email. Your keys and your inbox address stay on the server, never in the page.

<p>
<img src="docs/contact-form-light.png" width="49%" alt="Contact form in the light theme: a valid name in green, the email name@gmial.com in amber with the suggestion Did you mean name@gmail.com, a message and a faded Send button" />
<img src="docs/contact-form-dark.png" width="49%" alt="The same contact form in the dark theme" />
</p>

```mermaid
flowchart TD
    A(["✍️ Visitor presses Send"]) --> B{"🛡️ Passes the checks?<br/>spam, limits, fields"}
    B -->|No| C["❌ The form says why"]
    B -->|Yes| D["📨 Resend sends the email"]
    D --> E(["📬 It reaches your inbox"])
```

**[Open the contact form guide](contact-form/README.md)**

### Light and dark theme

New visitors get the setting of their phone or computer. After they press the button, their choice is remembered, and the page doesn't flash the wrong colours while it loads.

<p>
<img src="docs/theme-light.png" width="49%" alt="Example page in the light theme, with a round moon button" />
<img src="docs/theme-dark.png" width="49%" alt="The same page in the dark theme, with a round sun button" />
</p>

**[Open the theme guide](theme/README.md)**

### Drop-downs that close themselves

Open one, read it and scroll on. Once it is off the screen it closes by itself, and what you are reading stays in the same place.

<p>
<img src="docs/drop-downs-light.png" width="49%" alt="An open drop-down in the light theme, with two short paragraphs and a list" />
<img src="docs/drop-downs-dark.png" width="49%" alt="The same drop-down in the dark theme" />
</p>

**[Open the drop-downs guide](drop-downs/README.md)**

### Site check

Run one command before you publish. It lists broken links, old file versions and scripts that the browser would block, and it can repair the last two by itself.

```console
$ node check-site.mjs example
problem: _headers: inline script hash not allowed by the CSP: 'sha256-wGoYvL3v…' (browsers will block it).
problem: about.html: style.css should use ?v=569d67035b (has ?v=0000000000).
problem: index.html: style.css should use ?v=569d67035b (has ?v=0000000000).

3 problem(s). Run it again with --fix to repair the hashes and versions.
```

**[Open the site check guide](site-check/README.md)**

## Questions

<details>
<summary><b>Do I need all four?</b></summary>
<br>

No. Each folder works without the others.

</details>

<details>
<summary><b>Does it cost anything?</b></summary>
<br>

The code is free. The contact form uses Cloudflare and Resend, which have their own plans and limits, so check them before you start. The other three use no outside service.

</details>

<details>
<summary><b>Can I use it with WordPress, React or another tool?</b></summary>
<br>

The theme and the drop-downs are plain HTML, CSS and JavaScript, so they can go wherever you can add your own code. The guides are written for plain HTML sites, and other tools have not been tested.

</details>

<details>
<summary><b>Which browsers has it been tested in?</b></summary>
<br>

The example pages were tested in Chromium, at desktop and phone sizes, in light and dark. They have not been tested in Safari, in Firefox or on a real phone yet. If something looks wrong there, please open an issue.

</details>

## Help and problems

- **A question or a bug:** [open an issue](https://github.com/itifas/website-features/issues/new/choose).
- **A security problem:** please [report it privately](https://github.com/itifas/website-features/security/advisories/new), not in a public issue.
- **A fix of your own:** see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE). You can use, change and share this code, also in paid work, as long as you keep the copyright notice with it. The licence covers this repository only, not the text, photos and design of iakovostifas.com.
