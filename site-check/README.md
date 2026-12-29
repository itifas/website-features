# Site check

A script that looks through a plain HTML site and finds three mistakes that are easy to make by hand:

1. **Broken links** to your own pages, images and files.
2. **Old file versions.** Every CSS and JS link gets a short code, such as `style.css?v=569d67035b`, that changes when the file changes. Browsers then never show an old copy.
3. **Blocked scripts.** If your site has a Content Security Policy in a `_headers` file (Cloudflare and Netlify use one), an inline script only runs when its hash is listed there.

It can repair 2 and 3 by itself. It only needs Node.js 18 or newer, with nothing to install.

## Try it

The example has mistakes on purpose. In this folder, run:

```sh
node check-site.mjs example
```

It lists 3 problems. Repair them, then check again:

```sh
node check-site.mjs example --fix
node check-site.mjs example
```

## Add it to your site

1. Copy `check-site.mjs` into your project.
2. Run it with the folder that holds your HTML files, for example `node check-site.mjs public --fix`.
3. Run it again after every change to CSS, JavaScript or an inline script.
4. **On GitHub:** copy `check-site.yml` to `.github/workflows/check-site.yml` and change `public` to your folder. GitHub then checks every push.

## Good to know

- Only `.html` files directly in the folder are checked, not those in subfolders.
- Links to other websites are not checked.
- A link such as `about` counts as fine when `about.html` exists.
- If you work on Windows and GitHub reports versions that look right on your computer, add a `.gitattributes` file with the line `* text=auto eol=lf`. The codes depend on the line endings.
