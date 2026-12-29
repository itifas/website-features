// Contact form Worker: serves ./public and handles POST /api/contact.
//
// Settings are in wrangler.jsonc under "vars": SITE_HOSTS, CONTACT_EMAIL,
// EMAIL_FROM and DIRECT_EMAIL. The two secrets (RESEND_API_KEY and
// TURNSTILE_SECRET_KEY) go in the Cloudflare dashboard or in .dev.vars on your
// computer. Never commit them.

const CONTACT_PATH = "/api/contact";
const MAX_BODY_BYTES = 16 * 1024;
const LIMITS = { name: 100, email: 254, message: 2000, links: 3 };
const RESEND_TIMEOUT_MS = 8000;
// Cloudflare Turnstile: tokens are checked server-side before anything is sent.
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_TIMEOUT_MS = 5000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
// Daily caps, counted per UTC day by the ContactCounter Durable Object.
// Resend's free plan stops at 100 emails a day.
const DAILY_LIMIT_PER_IP = 10;
const DAILY_LIMIT_SITE = 60;
// Names: letters in any language (with their accents), spaces, hyphens,
// apostrophes and dots. public/contact-form.js checks the same rules as you type.
const NAME_ALLOWED = /^[\p{L}\p{M} '\u2019.-]+$/u;
const NAME_LINK = /www\.|https?:/i;
const NAME_MIN_LETTERS = 2;
const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

export default {
	async fetch(request, env) {
		const url = new URL(request.url);

		if (url.pathname === CONTACT_PATH) {
			if (request.method !== "POST") {
				return json({ error: "Use the form on the page to send a message." }, 405, {
					Allow: "POST",
				});
			}
			try {
				return await sendContactMessage(request, env);
			} catch (error) {
				console.error("contact: unexpected error", String(error && error.message));
				return json({ error: "The message could not be sent right now." }, 500);
			}
		}

		return env.ASSETS.fetch(request);
	},
};

// The addresses of your site, from the SITE_HOSTS setting.
function siteHosts(env) {
	return new Set(
		String(env.SITE_HOSTS || "")
			.split(",")
			.map((host) => host.trim().toLowerCase())
			.filter(Boolean),
	);
}

async function sendContactMessage(request, env) {
	// Only accept submissions sent by a browser from this site. Browsers always
	// send Origin with a POST, so a missing one means a script.
	const url = new URL(request.url);
	const origin = request.headers.get("Origin");
	if (!isAllowedOrigin(origin, url, siteHosts(env))) {
		console.warn("contact: rejected origin", origin === null ? "(none)" : origin.slice(0, 100));
		return json({ error: "This form only accepts messages from the website." }, 403);
	}

	const contentType = (request.headers.get("Content-Type") || "").toLowerCase();
	if (
		!contentType.startsWith("multipart/form-data") &&
		!contentType.startsWith("application/x-www-form-urlencoded")
	) {
		return json({ error: "Please send the message using the form." }, 415);
	}

	const declaredLength = Number(request.headers.get("Content-Length") || 0);
	if (declaredLength > MAX_BODY_BYTES) {
		return json({ error: "The message is too long." }, 413);
	}

	// Per-visitor rate limit (binding is optional so local runs still work).
	if (env.CONTACT_LIMITER) {
		const ip = request.headers.get("CF-Connecting-IP") || "unknown";
		const { success } = await env.CONTACT_LIMITER.limit({ key: `contact:${ip}` });
		if (!success) {
			console.warn("contact: rate limited");
			return json(
				{ error: "Too many messages in a short time. Please wait a minute and try again." },
				429,
				{ "Retry-After": "60" },
			);
		}
	}

	// Read at most MAX_BODY_BYTES, even when the sender gave no Content-Length.
	const body = await readBody(request, MAX_BODY_BYTES);
	if (body === null) {
		return json({ error: "The message is too long." }, 413);
	}

	let form;
	try {
		form = await new Response(body, {
			headers: { "Content-Type": request.headers.get("Content-Type") },
		}).formData();
	} catch {
		return json({ error: "Please send the message using the form." }, 400);
	}

	// The form only has text fields. A file upload means a script.
	for (const [, value] of form) {
		if (typeof value !== "string") {
			return json({ error: "Please send the message using the form." }, 400);
		}
	}

	// Honeypot: real visitors never see or fill this field. Pretend success for bots.
	if (String(form.get("website") || "").trim() !== "") {
		console.warn("contact: honeypot filled, message dropped");
		return json({ success: true });
	}

	const name = singleLine(form.get("Name")).slice(0, LIMITS.name + 1);
	const email = singleLine(form.get("Email")).slice(0, LIMITS.email + 1);
	const message = cleanMessage(form.get("Message"));

	if (!name || !email || !message) {
		return json({ error: "Please fill in your name, email address and message." }, 400);
	}
	if (name.length > LIMITS.name) {
		return json({ error: `Please keep your name under ${LIMITS.name} characters.` }, 400);
	}
	if (NAME_LINK.test(name)) {
		return json({ error: "Please don't put a web address in your name." }, 400);
	}
	if (!NAME_ALLOWED.test(name)) {
		return json(
			{ error: "Please use letters only in your name. Spaces, hyphens, apostrophes and dots are fine." },
			400,
		);
	}
	if ((name.match(/\p{L}/gu) || []).length < NAME_MIN_LETTERS) {
		return json({ error: `Please enter at least ${NAME_MIN_LETTERS} letters for your name.` }, 400);
	}
	if (email.length > LIMITS.email || !EMAIL_PATTERN.test(email)) {
		return json({ error: "Please enter a valid email address." }, 400);
	}
	if (message.length > LIMITS.message) {
		return json(
			{ error: `Please keep your message under ${LIMITS.message} characters.` },
			400,
		);
	}
	const links = countLinks(message);
	if (links > LIMITS.links) {
		return json(
			{ error: `Please include no more than ${LIMITS.links} links in your message.` },
			400,
		);
	}

	const check = await verifyTurnstile(form.get("cf-turnstile-response"), request, url, env);
	if (check) return check;

	if (!env.RESEND_API_KEY || !env.CONTACT_EMAIL || !env.EMAIL_FROM || !env.DIRECT_EMAIL) {
		console.error("contact: missing configuration", {
			hasKey: Boolean(env.RESEND_API_KEY),
			hasTo: Boolean(env.CONTACT_EMAIL),
			hasFrom: Boolean(env.EMAIL_FROM),
			hasDirect: Boolean(env.DIRECT_EMAIL),
		});
		return json({ error: "The contact form is not available right now. Please email me directly." }, 503);
	}

	// Last check before sending: the daily caps. Only messages that passed
	// everything above are counted.
	const capped = await countDailyMessage(request, env);
	if (capped) return capped;

	let resendResponse;
	try {
		resendResponse = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${env.RESEND_API_KEY}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from: env.EMAIL_FROM,
				to: [env.CONTACT_EMAIL],
				reply_to: email,
				subject: `[Website form] Message from ${firstChars(name, 80)}`,
				text:
					`Sent through the contact form at ${url.hostname}. ` +
					"The name and email address below are not verified.\n\n" +
					`Name: ${name}\nEmail: ${email}\nLinks in message: ${links}\n\n${message}`,
			}),
			signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
		});
	} catch (error) {
		const reason = error && error.name === "TimeoutError" ? "timed out" : "unreachable";
		console.error(`contact: Resend ${reason}`, String(error && error.message));
		return json({ error: "The message could not be sent right now. Please try again later." }, 502);
	}

	if (!resendResponse.ok) {
		// Resend error bodies describe the problem (for example an unverified domain)
		// and never contain the API key. They are logged, never shown to the visitor.
		const detail = (await resendResponse.text().catch(() => "")).slice(0, 500);
		if (/quota/i.test(detail)) {
			console.error("contact: resend daily quota exceeded", resendResponse.status);
			return dailyLimitReached(env);
		}
		console.error("contact: Resend rejected the message", resendResponse.status, detail);
		return json({ error: "The message could not be sent right now. Please try again later." }, 502);
	}

	console.log("contact: message sent");
	return json({ success: true });
}

// Checks the Turnstile token with Cloudflare. Returns null when the visitor
// passed, or the response to send back when they did not.
async function verifyTurnstile(token, request, url, env) {
	const local = LOCAL_HOSTS.has(url.hostname);
	if (!env.TURNSTILE_SECRET_KEY) {
		if (local) {
			console.warn("contact: turnstile skipped (no secret, local request)");
			return null;
		}
		console.error("contact: missing configuration TURNSTILE_SECRET_KEY");
		return json({ error: "The contact form is not available right now. Please email me directly." }, 503);
	}

	const refused = json(
		{
			error: `The spam check didn't pass. Please wait for it to finish and send again, or email me at ${env.DIRECT_EMAIL}.`,
		},
		403,
	);
	// Turnstile tokens are at most 2048 characters.
	if (!token || token.length > 2048) {
		console.warn("contact: turnstile failed missing-input-response");
		return refused;
	}

	let result;
	try {
		const response = await fetch(TURNSTILE_VERIFY_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				secret: env.TURNSTILE_SECRET_KEY,
				response: token,
				remoteip: request.headers.get("CF-Connecting-IP") || undefined,
			}),
			signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
		});
		result = await response.json();
	} catch (error) {
		const reason = error && error.name === "TimeoutError" ? "timed out" : "unreachable";
		console.error(`contact: turnstile ${reason}`);
		return json({ error: "The message could not be sent right now. Please try again later." }, 502);
	}

	if (!result || result.success !== true) {
		const codes = Array.isArray(result && result["error-codes"]) ? result["error-codes"] : [];
		console.warn("contact: turnstile failed", codes.join(",").slice(0, 100) || "unknown");
		return refused;
	}
	// The token must come from the widget on this site. Cloudflare's test keys,
	// used only with local `wrangler dev`, report a different hostname.
	if (!local && !siteHosts(env).has(result.hostname)) {
		console.warn("contact: turnstile failed wrong-hostname", String(result.hostname).slice(0, 100));
		return refused;
	}
	return null;
}

function dailyLimitReached(env) {
	const now = new Date();
	const nextDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
	return json(
		{
			error: `The contact form has reached its daily limit. Please email me directly at ${env.DIRECT_EMAIL}.`,
		},
		429,
		{ "Retry-After": String(Math.max(60, Math.ceil((nextDay - now.getTime()) / 1000))) },
	);
}

// Asks the ContactCounter Durable Object to count this message. Returns null
// when it may be sent, or the response to send back when a cap is reached.
// The visitor's IP address is only passed on as a hash that changes every day.
async function countDailyMessage(request, env) {
	if (!env.CONTACT_COUNTER) {
		console.error("contact: missing configuration CONTACT_COUNTER");
		return json({ error: "The contact form is not available right now. Please email me directly." }, 503);
	}
	const ip = request.headers.get("CF-Connecting-IP") || "unknown";
	const day = utcDay();
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}:${ip}`));
	const ipKey = [...new Uint8Array(digest)]
		.slice(0, 16)
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");

	let result;
	try {
		const counter = env.CONTACT_COUNTER.get(env.CONTACT_COUNTER.idFromName("contact-form"));
		const response = await counter.fetch("https://contact-counter/count", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ ipKey }),
		});
		result = await response.json();
	} catch (error) {
		console.error("contact: daily counter unavailable", String(error && error.message));
		return json({ error: "The message could not be sent right now. Please try again later." }, 502);
	}
	if (result && result.allowed === true) return null;
	console.warn(`contact: daily limit reached (${result && result.reason === "ip" ? "visitor" : "site"})`);
	return dailyLimitReached(env);
}

function utcDay(date = new Date()) {
	return date.toISOString().slice(0, 10);
}

// Durable Object that counts accepted messages per UTC day: one count for the
// whole site and one per visitor (keyed by a hashed IP address). Requests to
// one Durable Object run one at a time, and no other request can run while
// it reads and writes its storage, so checking and adding up is atomic.
// Everything from earlier days is deleted on the first message of a new day.
export class ContactCounter {
	constructor(state) {
		this.storage = state.storage;
	}

	async fetch(request) {
		let ipKey;
		try {
			({ ipKey } = await request.json());
		} catch {}
		if (typeof ipKey !== "string" || !/^[0-9a-f]{32}$/.test(ipKey)) {
			return Response.json({ error: "bad request" }, { status: 400 });
		}

		const day = utcDay();
		if ((await this.storage.get("day")) !== day) {
			await this.storage.deleteAll();
			await this.storage.put("day", day);
		}
		const site = (await this.storage.get("site")) || 0;
		const visitor = (await this.storage.get(`ip:${ipKey}`)) || 0;
		if (site >= DAILY_LIMIT_SITE) return Response.json({ allowed: false, reason: "site" });
		if (visitor >= DAILY_LIMIT_PER_IP) return Response.json({ allowed: false, reason: "ip" });
		await this.storage.put({ site: site + 1, [`ip:${ipKey}`]: visitor + 1 });
		return Response.json({ allowed: true });
	}
}

// The Origin must be the host the request was sent to, or one of the
// SITE_HOSTS over https. "null", look-alikes and missing values are refused.
function isAllowedOrigin(origin, requestUrl, allowedHosts) {
	if (!origin) return false;
	let parsed;
	try {
		parsed = new URL(origin);
	} catch {
		return false;
	}
	if (parsed.origin !== origin.replace(/\/$/, "")) return false;
	if (parsed.protocol === requestUrl.protocol && parsed.host === requestUrl.host) return true;
	return parsed.protocol === "https:" && allowedHosts.has(parsed.host);
}

// Reads the request body into memory, stopping as soon as it passes `limit`
// bytes. Returns null when the body is too large.
async function readBody(request, limit) {
	if (!request.body) return new Uint8Array(0);
	const reader = request.body.getReader();
	const chunks = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > limit) {
			await reader.cancel().catch(() => {});
			return null;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

// Invisible characters (zero-width, bidi overrides and other format
// characters), control characters and line/paragraph separators.
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu;
// The same, except newline and tab, which a message may contain.
const HIDDEN_IN_MESSAGE = /(?![\n\t])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

function singleLine(value) {
	return String(value || "")
		.replace(HIDDEN_CHARACTERS, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function cleanMessage(value) {
	return String(value || "")
		.replace(/\r\n?/g, "\n")
		.replace(HIDDEN_IN_MESSAGE, "")
		.trim();
}

// Counts web addresses: anything starting with http://, https:// or www.
function countLinks(text) {
	return (text.match(/(?:\bhttps?:\/\/|\bwww\.)\S*/gi) || []).length;
}

// The first `count` characters, without splitting an emoji in half.
function firstChars(text, count) {
	return Array.from(text).slice(0, count).join("");
}

function json(body, status = 200, extraHeaders = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
			...extraHeaders,
		},
	});
}
