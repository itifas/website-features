// Checks a static site for mistakes that are easy to make by hand.
//
//   node check-site.mjs public        report problems, exit 1 if any
//   node check-site.mjs public --fix  rewrite the ?v= hashes and the CSP hash
//
// "public" is the folder with your HTML files. Only the .html files directly in
// it are checked, not the ones in subfolders.
//
// Checks:
//   1. Every inline <script> (except JSON data blocks) is allowed by its
//      SHA-256 hash in the Content-Security-Policy in the _headers file.
//      Skipped when there is no _headers file.
//   2. Every css/js link carries ?v=<first 10 hex chars of the file's SHA-256>,
//      so browsers fetch a changed file instead of a cached copy.
//   3. Every local href/src points at a file that exists ("terms" may mean "terms.html").
//      Links inside HTML comments are skipped, so a commented-out snippet may
//      hold a placeholder. Once it is uncommented, the placeholder is checked.
// No dependencies: runs on plain Node 18+.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";

const folder = process.argv.slice(2).find((argument) => !argument.startsWith("--"));
if (!folder || !existsSync(folder)) {
	console.error("Usage: node check-site.mjs <folder with your HTML files> [--fix]");
	process.exit(2);
}
const root = resolve(folder);
const fix = process.argv.includes("--fix");
const problems = [];
const fixed = [];

const sha256 = (data, encoding) => createHash("sha256").update(data).digest(encoding);
const htmlFiles = readdirSync(root).filter((name) => name.endsWith(".html"));
if (!htmlFiles.length) {
	console.error(`No .html files in ${folder}.`);
	process.exit(2);
}

// 1. Inline script hashes.
// Browsers hash the script with \n line endings, whatever the file uses.
const scriptHashes = new Set();
for (const name of htmlFiles) {
	const html = readFileSync(join(root, name), "utf8");
	for (const match of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)) {
		const attributes = match[1] || "";
		if (/\bsrc=/.test(attributes) || /type="application\/(ld\+)?json"/.test(attributes)) continue;
		scriptHashes.add(`'sha256-${sha256(match[2].replace(/\r\n?/g, "\n"), "base64")}'`);
	}
}
const headersPath = join(root, "_headers");
const hasHeaders = existsSync(headersPath);
let headers = hasHeaders ? readFileSync(headersPath, "utf8") : "";
const cspMatch = headers.match(/^\s*Content-Security-Policy:.*?script-src ([^;\r\n]*)/m);
if (!hasHeaders) {
	console.log("No _headers file, so the inline script check is skipped.");
} else if (!cspMatch) {
	problems.push("_headers: no script-src directive found in the Content-Security-Policy.");
} else {
	const listed = new Set(cspMatch[1].split(/\s+/).filter((t) => t.startsWith("'sha256-")));
	const missing = [...scriptHashes].filter((h) => !listed.has(h));
	const unused = [...listed].filter((h) => !scriptHashes.has(h));
	if (missing.length || unused.length) {
		if (fix) {
			const kept = cspMatch[1].split(/\s+/).filter((t) => t && !t.startsWith("'sha256-"));
			const newList = [...kept, ...scriptHashes].join(" ");
			headers = headers.replace(cspMatch[0], () => cspMatch[0].replace(`script-src ${cspMatch[1]}`, () => `script-src ${newList}`));
			writeFileSync(headersPath, headers);
			fixed.push("_headers: updated the inline script hash.");
		} else {
			if (missing.length)
				problems.push(`_headers: inline script hash not allowed by the CSP: ${missing.join(" ")} (browsers will block it).`);
			if (unused.length)
				problems.push(`_headers: CSP lists a hash no inline script uses: ${unused.join(" ")}.`);
		}
	}
}

// 2 and 3. Asset versions and local links.
for (const name of htmlFiles) {
	const path = join(root, name);
	let html = readFileSync(path, "utf8");
	let changed = false;
	const comments = [...html.matchAll(/<!--[\s\S]*?-->/g)].map((m) => [m.index, m.index + m[0].length]);
	const inComment = (offset) => comments.some(([start, end]) => offset >= start && offset < end);
	html = html.replace(/\b(href|src)="([^"#]+?)(#[^"]*)?"/g, (whole, attribute, url, _hash, offset) => {
		if (inComment(offset)) return whole;
		if (/^(https?:|mailto:|tel:|data:|\/\/)/.test(url)) return whole;
		const [filePart, query = ""] = url.split("?");
		const target = filePart.startsWith("/")
			? join(root, filePart)
			: join(root, posix.dirname(name), filePart);
		let local = filePart === "/" || filePart === "" ? join(root, "index.html") : target;
		// Cloudflare serves "page.html" at "/page" too, so clean links to pages are fine.
		if (!existsSync(local) && existsSync(local + ".html")) local = local + ".html";
		if (!existsSync(local)) {
			problems.push(`${name}: ${attribute}="${url}" points at a missing file.`);
			return whole;
		}
		if (!/\.(css|js)$/.test(filePart)) return whole;
		const expected = sha256(readFileSync(local), "hex").slice(0, 10);
		const current = new URLSearchParams(query).get("v");
		if (current === expected) return whole;
		if (fix) {
			changed = true;
			fixed.push(`${name}: ${filePart} now uses ?v=${expected}.`);
			return whole.replace(url, `${filePart}?v=${expected}`);
		}
		problems.push(`${name}: ${filePart} should use ?v=${expected} (has ${current ? `?v=${current}` : "no version"}).`);
		return whole;
	});
	if (changed) writeFileSync(path, html);
}

for (const line of fixed) console.log(`fixed: ${line}`);
if (problems.length) {
	for (const line of problems) console.error(`problem: ${line}`);
	console.error(`\n${problems.length} problem(s). Run it again with --fix to repair the hashes and versions.`);
	process.exit(1);
}
console.log(`Site check passed (pages checked in ${folder}: ${htmlFiles.length}).`);
