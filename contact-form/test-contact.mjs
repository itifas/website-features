// Attack tests for the contact form in worker.js.
//
//   node test-contact.mjs
//
// Runs the real Worker code with fake Cloudflare bindings and a fake global
// fetch for Resend and Turnstile, so nothing leaves this computer and no email
// is sent. The daily-cap tests use the real ContactCounter Durable Object class
// with in-memory storage. No dependencies: plain Node 22.

import worker, { ContactCounter } from "./worker.js";

const SITE = "https://your-site.example";
const CONTACT_EMAIL = "inbox@example.test";
const RESEND_KEY = "re_test_key_never_shown";
const TURNSTILE_SECRET = "turnstile_test_secret_never_shown";
const GOOD_TOKEN = "good-token";

// ---------- fakes ----------

let resendCalls = [];
let turnstileCalls = [];
let resendHandler;
let turnstileHandler;

function resetNetwork() {
	resendCalls = [];
	turnstileCalls = [];
	resendHandler = () => Response.json({ id: "email_1" });
	turnstileHandler = (body) =>
		Response.json(
			body.response === GOOD_TOKEN
				? { success: true, hostname: "your-site.example", "error-codes": [] }
				: { success: false, "error-codes": ["invalid-input-response"] },
		);
}

globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === "string" ? input : input.url;
	const body = init.body ? JSON.parse(init.body) : {};
	if (url === "https://api.resend.com/emails") {
		resendCalls.push({ headers: init.headers, body });
		return resendHandler(body, init.signal);
	}
	if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
		turnstileCalls.push(body);
		return turnstileHandler(body, init.signal);
	}
	throw new Error(`Unexpected network request to ${url}`);
};

// Rate limiter binding: `limit` calls per key (5 per minute in production).
function fakeLimiter(limit = 5) {
	const counts = new Map();
	return {
		async limit({ key }) {
			const n = (counts.get(key) || 0) + 1;
			counts.set(key, n);
			return { success: n <= limit };
		},
	};
}

// In-memory storage with the Durable Object storage methods the counter uses.
function fakeStorage() {
	const data = new Map();
	return {
		data,
		async get(key) {
			return data.get(key);
		},
		async put(key, value) {
			if (typeof key === "object") for (const [k, v] of Object.entries(key)) data.set(k, v);
			else data.set(key, value);
		},
		async deleteAll() {
			data.clear();
		},
	};
}

// Durable Object namespace binding backed by one real ContactCounter.
function fakeCounterNamespace() {
	const storage = fakeStorage();
	const counter = new ContactCounter({ storage });
	return {
		storage,
		idFromName: (name) => name,
		get: () => ({ fetch: (url, init) => counter.fetch(new Request(url, init)) }),
	};
}

function makeEnv(overrides = {}) {
	return {
		ASSETS: { fetch: async () => new Response("static page") },
		CONTACT_LIMITER: { limit: async () => ({ success: true }) },
		CONTACT_COUNTER: fakeCounterNamespace(),
		RESEND_API_KEY: RESEND_KEY,
		TURNSTILE_SECRET_KEY: TURNSTILE_SECRET,
		CONTACT_EMAIL,
		EMAIL_FROM: "Website <contact@your-site.example>",
		DIRECT_EMAIL: "contact@your-site.example",
		SITE_HOSTS: "your-site.example, www.your-site.example",
		...overrides,
	};
}

const validFields = () => ({
	Name: "Ana Visitor",
	Email: "ana@example.org",
	Message: "Hello, I saw your site.",
	"cf-turnstile-response": GOOD_TOKEN,
});

// Builds a multipart POST like the browser form does.
function formRequest(fields, { url = `${SITE}/api/contact`, origin = SITE, ip = "203.0.113.7", method = "POST" } = {}) {
	const form = new FormData();
	for (const [key, value] of Object.entries(fields)) {
		for (const v of Array.isArray(value) ? value : [value]) form.append(key, v);
	}
	const headers = { "CF-Connecting-IP": ip };
	if (origin !== null) headers.Origin = origin; // null = send no Origin header
	return new Request(url, { method, body: method === "GET" ? undefined : form, headers });
}

// A request-shaped object, for headers a real Request would not let us set
// (Content-Length) or bodies streamed without a length.
function rawRequest({ body = null, headers = {}, url = `${SITE}/api/contact` } = {}) {
	return {
		url,
		method: "POST",
		headers: new Headers({ Origin: SITE, "CF-Connecting-IP": "203.0.113.7", ...headers }),
		body,
	};
}

// ---------- test runner ----------

const results = [];
let logs = [];
for (const level of ["log", "warn", "error"]) {
	console[level] = (...args) => logs.push(`[${level}] ${args.map(String).join(" ")}`);
}
const print = (line) => process.stdout.write(`${line}\n`);

async function test(name, fn) {
	resetNetwork();
	logs = [];
	try {
		await fn();
		results.push({ name, ok: true });
		print(`  ok    ${name}`);
	} catch (error) {
		results.push({ name, ok: false });
		print(`  FAIL  ${name}\n        ${error.message}`);
		for (const line of logs) print(`        ${line}`);
	}
}

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

// Sends a request and checks the status, whether Resend was called, and the
// safety headers on every JSON answer.
async function expect(request, env, status, { sent = false } = {}) {
	const before = resendCalls.length;
	const response = await worker.fetch(request, env);
	const text = await response.text();
	assert(response.status === status, `expected status ${status}, got ${response.status}: ${text}`);
	const didSend = resendCalls.length > before;
	assert(didSend === sent, sent ? "expected an email to be sent" : "an email was sent but should not have been");
	if ((response.headers.get("Content-Type") || "").includes("application/json")) {
		assert(response.headers.get("Cache-Control") === "no-store", "JSON response is missing Cache-Control: no-store");
		assert(response.headers.get("X-Content-Type-Options") === "nosniff", "JSON response is missing nosniff");
		assert(!text.includes(RESEND_KEY) && !text.includes(TURNSTILE_SECRET), "a secret appears in the response");
	}
	return { response, text, body: text.startsWith("{") ? JSON.parse(text) : null };
}

const lastEmail = () => resendCalls[resendCalls.length - 1].body;

// ---------- tests ----------

print("Contact form attack tests");

print("\nMethods and paths");
await test("GET → 405", async () => {
	await expect(formRequest({}, { method: "GET" }), makeEnv(), 405);
});
await test("PUT → 405", async () => {
	await expect(formRequest(validFields(), { method: "PUT" }), makeEnv(), 405);
});
await test("other addresses serve the static files", async () => {
	const response = await worker.fetch(new Request(`${SITE}/`), makeEnv());
	assert((await response.text()) === "static page", "the page was not served");
});

print("\nA real message");
await test("valid same-site submission with a valid token → 200, one email", async () => {
	const env = makeEnv();
	await expect(formRequest({ ...validFields(), to: "attacker@evil.example" }), env, 200, { sent: true });
	assert(resendCalls.length === 1, `expected 1 Resend call, got ${resendCalls.length}`);
	const email = lastEmail();
	assert(email.subject.startsWith("[Website form] Message from Ana Visitor"), `subject was "${email.subject}"`);
	assert(
		email.text.startsWith(
			"Sent through the contact form at your-site.example. The name and email address below are not verified.",
		),
		"body doesn't start with the 'not verified' line",
	);
	assert(email.text.includes("Links in message: 0"), "body doesn't count links");
	assert(JSON.stringify(email.to) === JSON.stringify([CONTACT_EMAIL]), `recipient was ${JSON.stringify(email.to)}`);
	assert(email.reply_to === "ana@example.org", "reply_to should be the visitor's address");
	assert(turnstileCalls.length === 1 && turnstileCalls[0].remoteip === "203.0.113.7", "Turnstile not checked with the IP");
});

print("\nOrigin");
for (const [label, origin] of [
	["foreign Origin", "https://evil.example"],
	["null Origin", "null"],
	["look-alike your-site.example.evil.example", "https://your-site.example.evil.example"],
	["no Origin", null],
	["forged http://localhost on the production host", "http://localhost"],
	["http:// version of the site", "http://your-site.example"],
]) {
	await test(`${label} → 403, nothing sent`, async () => {
		await expect(formRequest(validFields(), { origin }), makeEnv(), 403);
		assert(turnstileCalls.length === 0, "Turnstile should not even be asked");
	});
}
await test("www.your-site.example Origin is accepted", async () => {
	await expect(formRequest(validFields(), { origin: "https://www.your-site.example" }), makeEnv(), 200, { sent: true });
});
await test("local wrangler dev: Origin equals the request's own host → accepted", async () => {
	const local = "http://localhost:8787";
	await expect(formRequest(validFields(), { url: `${local}/api/contact`, origin: local }), makeEnv(), 200, { sent: true });
});

print("\nBody format and size");
await test("JSON body → 415", async () => {
	const request = rawRequest({
		headers: { "Content-Type": "application/json" },
		body: new Blob([JSON.stringify(validFields())]).stream(),
	});
	await expect(request, makeEnv(), 415);
});
await test("declared Content-Length over 16 KB → 413", async () => {
	const request = rawRequest({
		headers: { "Content-Type": "multipart/form-data; boundary=x", "Content-Length": String(17 * 1024) },
		body: new Blob(["x"]).stream(),
	});
	await expect(request, makeEnv(), 413);
});
await test("20 MB streamed with no Content-Length → 413 after reading at most 16 KB + one chunk", async () => {
	const chunk = new Uint8Array(1024).fill(97);
	let pulled = 0;
	const total = 20 * 1024 * 1024;
	const body = new ReadableStream(
		{
			pull(controller) {
				if (pulled >= total) return controller.close();
				pulled += chunk.byteLength;
				controller.enqueue(chunk);
			},
		},
		{ highWaterMark: 0 },
	);
	const request = rawRequest({ headers: { "Content-Type": "multipart/form-data; boundary=x" }, body });
	await expect(request, makeEnv(), 413);
	assert(pulled <= 16 * 1024 + 2 * chunk.byteLength, `read ${pulled} bytes before stopping`);
});
await test("multipart without a boundary → 400", async () => {
	const request = rawRequest({
		headers: { "Content-Type": "multipart/form-data" },
		body: new Blob(["Name=a&Email=b"]).stream(),
	});
	await expect(request, makeEnv(), 400);
});

print("\nFields");
await test("file part in Name → 400", async () => {
	await expect(formRequest({ ...validFields(), Name: new File(["x"], "name.txt") }), makeEnv(), 400);
});
await test("CRLF in the name → subject stays on one line", async () => {
	await expect(formRequest({ ...validFields(), Name: "Bob\r\nSmith" }), makeEnv(), 200, { sent: true });
	assert(!/[\r\n]/.test(lastEmail().subject), "subject contains a line break");
	assert(lastEmail().subject.endsWith("Bob Smith"), `subject was "${lastEmail().subject}"`);
});
await test("header injection in the name (Bcc:, @) → 400", async () => {
	await expect(formRequest({ ...validFields(), Name: "Bob\r\nBcc: victim@example.org" }), makeEnv(), 400);
});
for (const name of ["Γιώργος Παπαδόπουλος", "O'Brien", "O\u2019Brien", "Jean-Luc Picard", "J. R. R. Tolkien", "Zo\u00eb", "Zoe\u0308"]) {
	await test(`name ${JSON.stringify(name)} → 200`, async () => {
		await expect(formRequest({ ...validFields(), Name: name }), makeEnv(), 200, { sent: true });
	});
}
for (const [name, words] of [
	["A", "at least 2 letters"],
	["-.", "at least 2 letters"],
	["A.", "at least 2 letters"],
	["John3", "letters only"],
	["http://x", "web address"],
	["www.spam.example", "web address"],
	["a@b", "letters only"],
	["Ana_Smith", "letters only"],
	["<b>Ana</b>", "letters only"],
]) {
	await test(`name ${JSON.stringify(name)} → 400 (${words})`, async () => {
		const { body } = await expect(formRequest({ ...validFields(), Name: name }), makeEnv(), 400);
		assert(body.error.toLowerCase().includes(words), `message was "${body.error}"`);
	});
}
await test("two addresses in Email → 400", async () => {
	await expect(formRequest({ ...validFields(), Email: "a@x.org, b@y.org" }), makeEnv(), 400);
});
await test("newline in Email → 400", async () => {
	await expect(formRequest({ ...validFields(), Email: "a@x.org\nBcc: b@y.org" }), makeEnv(), 400);
});
await test("2001-character message → 400", async () => {
	await expect(formRequest({ ...validFields(), Message: "a".repeat(2001) }), makeEnv(), 400);
});
await test("2000-character message → 200", async () => {
	await expect(formRequest({ ...validFields(), Message: "a".repeat(2000) }), makeEnv(), 200, { sent: true });
});
await test("whitespace-only message → 400", async () => {
	await expect(formRequest({ ...validFields(), Message: " \n\t  " }), makeEnv(), 400);
});
await test("message of only invisible characters → 400", async () => {
	await expect(formRequest({ ...validFields(), Message: "\u200b\u202e\u2066" }), makeEnv(), 400);
});
await test("bidi and zero-width characters removed from the subject and message", async () => {
	const hidden = "\u200b\u200c\u200d\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069\ufeff\u00ad\u2028";
	await expect(
		formRequest({ ...validFields(), Name: `Ana${hidden}gpj.exe`, Message: `Hi${hidden}\nthere\tfriend` }),
		makeEnv(),
		200,
		{ sent: true },
	);
	const email = lastEmail();
	assert(!/[\p{Cf}\p{Cc}\u2028]/u.test(email.subject), `subject still has hidden characters: ${JSON.stringify(email.subject)}`);
	const message = email.text.split("\n\n").slice(2).join("\n\n");
	assert(message === "Hi\nthere\tfriend", `message was ${JSON.stringify(message)}`);
});
await test("4 links → 400", async () => {
	const Message = "http://a.example https://b.example www.c.example https://d.example";
	await expect(formRequest({ ...validFields(), Message }), makeEnv(), 400);
});
await test("3 links → 200, counted in the email", async () => {
	const Message = "See https://www.a.example and http://b.example and www.c.example";
	await expect(formRequest({ ...validFields(), Message }), makeEnv(), 200, { sent: true });
	assert(lastEmail().text.includes("Links in message: 3"), "link count missing or wrong");
});

print("\nSpam trap and per-minute limit");
await test("honeypot filled → 200 but nothing sent", async () => {
	await expect(formRequest({ ...validFields(), website: "http://spam.example" }), makeEnv(), 200);
	assert(turnstileCalls.length === 0, "Turnstile should not be asked for a bot");
});
await test("6th message in a minute from one IP → 429", async () => {
	const env = makeEnv({ CONTACT_LIMITER: fakeLimiter(5) });
	for (let i = 0; i < 5; i++) await expect(formRequest(validFields()), env, 200, { sent: true });
	const { response } = await expect(formRequest(validFields()), env, 429);
	assert(response.headers.get("Retry-After") === "60", "missing Retry-After");
});

print("\nTurnstile");
await test("Cloudflare's test secret on a real site is refused", async () => {
	turnstileHandler = () => Response.json({ success: true, hostname: "example.com", "error-codes": [] });
	await expect(formRequest(validFields()), makeEnv(), 403);
});
await test("SITE_HOSTS missing → 403, nothing sent", async () => {
	await expect(formRequest(validFields()), makeEnv({ SITE_HOSTS: undefined }), 403);
});
await test("missing token → 403", async () => {
	const fields = validFields();
	delete fields["cf-turnstile-response"];
	await expect(formRequest(fields), makeEnv(), 403);
	assert(turnstileCalls.length === 0, "no point asking Cloudflare without a token");
});
await test("forged token → 403", async () => {
	await expect(formRequest({ ...validFields(), "cf-turnstile-response": "forged" }), makeEnv(), 403);
	assert(turnstileCalls.length === 1, "token should be checked with Cloudflare");
});
await test("oversized token → 403 without asking Cloudflare", async () => {
	await expect(formRequest({ ...validFields(), "cf-turnstile-response": "x".repeat(2049) }), makeEnv(), 403);
	assert(turnstileCalls.length === 0, "should be refused before siteverify");
});
await test("siteverify says the token is from another site → 403", async () => {
	turnstileHandler = () => Response.json({ success: true, hostname: "evil.example", "error-codes": [] });
	await expect(formRequest(validFields()), makeEnv(), 403);
});
await test("secret missing on the production host → 503", async () => {
	await expect(formRequest(validFields()), makeEnv({ TURNSTILE_SECRET_KEY: undefined }), 503);
});
await test("secret missing on localhost → check skipped for local testing", async () => {
	const local = "http://127.0.0.1:8787";
	const env = makeEnv({ TURNSTILE_SECRET_KEY: undefined });
	await expect(formRequest(validFields(), { url: `${local}/api/contact`, origin: local }), env, 200, { sent: true });
	assert(turnstileCalls.length === 0, "should not call siteverify without a secret");
});
await test("siteverify unreachable → 502, nothing sent", async () => {
	turnstileHandler = () => {
		throw new TypeError("network down");
	};
	await expect(formRequest(validFields()), makeEnv(), 502);
});
await test("logs never contain the token or the secret", async () => {
	await expect(formRequest({ ...validFields(), "cf-turnstile-response": "forged-secret-token" }), makeEnv(), 403);
	const all = logs.join("\n");
	assert(!all.includes("forged-secret-token") && !all.includes(TURNSTILE_SECRET), "token or secret logged");
});

print("\nDaily caps");
await test("11th message in a day from one IP → 429", async () => {
	const env = makeEnv();
	for (let i = 0; i < 10; i++) await expect(formRequest(validFields()), env, 200, { sent: true });
	const { body } = await expect(formRequest(validFields()), env, 429);
	assert(body.error.includes("contact@your-site.example"), "should point to the email address");
	await expect(formRequest(validFields(), { ip: "198.51.100.1" }), env, 200, { sent: true });
});
await test("61st message in a day for the whole site → 429", async () => {
	const env = makeEnv();
	for (let i = 0; i < 60; i++) await expect(formRequest(validFields(), { ip: `10.0.0.${i}` }), env, 200, { sent: true });
	await expect(formRequest(validFields(), { ip: "10.0.1.1" }), env, 429);
});
await test("refused messages don't use up the daily cap", async () => {
	const env = makeEnv();
	for (let i = 0; i < 15; i++) await expect(formRequest({ ...validFields(), Message: "" }), env, 400);
	await expect(formRequest(validFields()), env, 200, { sent: true });
	assert(env.CONTACT_COUNTER.storage.data.get("site") === 1, "only the sent message should be counted");
});
await test("a new UTC day clears yesterday's counts", async () => {
	const env = makeEnv();
	for (let i = 0; i < 10; i++) await expect(formRequest(validFields()), env, 200, { sent: true });
	env.CONTACT_COUNTER.storage.data.set("day", "2000-01-01");
	await expect(formRequest(validFields()), env, 200, { sent: true });
	assert(env.CONTACT_COUNTER.storage.data.get("site") === 1, "counts were not reset");
});
await test("the counter never stores the IP address itself", async () => {
	const env = makeEnv();
	await expect(formRequest(validFields()), env, 200, { sent: true });
	const stored = JSON.stringify([...env.CONTACT_COUNTER.storage.data]);
	assert(!stored.includes("203.0.113.7"), "raw IP stored");
});

print("\nResend failures");
await test("hanging Resend → 502 in under 10 s", async () => {
	resendHandler = (_, signal) =>
		new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
	const started = Date.now();
	// Node doesn't wait for AbortSignal.timeout on its own; keep it running.
	const keepAlive = setInterval(() => {}, 1000);
	try {
		await expect(formRequest(validFields()), makeEnv(), 502, { sent: true });
	} finally {
		clearInterval(keepAlive);
	}
	const seconds = (Date.now() - started) / 1000;
	assert(seconds < 10, `took ${seconds.toFixed(1)} s`);
});
await test("Resend 422 → generic 502 without Resend's details or the key", async () => {
	resendHandler = () =>
		Response.json({ name: "validation_error", message: `The domain is not verified ${RESEND_KEY}` }, { status: 422 });
	const { text } = await expect(formRequest(validFields()), makeEnv(), 502, { sent: true });
	assert(!text.includes("validation_error") && !text.includes("domain"), `details leaked: ${text}`);
});
await test("Resend daily quota error → 429 'email me directly', logged clearly", async () => {
	resendHandler = () =>
		Response.json({ name: "daily_quota_exceeded", message: "You have reached your daily email sending quota." }, { status: 429 });
	const { body } = await expect(formRequest(validFields()), makeEnv(), 429, { sent: true });
	assert(body.error.includes("contact@your-site.example"), "should point to the email address");
	assert(logs.some((line) => line.includes("contact: resend daily quota exceeded")), "quota not logged");
});
await test("Resend key missing → 503, nothing sent", async () => {
	await expect(formRequest(validFields()), makeEnv({ RESEND_API_KEY: undefined }), 503);
});

// ---------- summary ----------

const failed = results.filter((r) => !r.ok);
print(`\n${results.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
