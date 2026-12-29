// Contact form: checks the fields as you type, runs the spam check and sends
// through the Worker at /api/contact. The name and email rules match worker.js.
"use strict";
(function () {
	var form = document.querySelector(".contact-form");
	var directEmail = form.dataset.email; // shown when something goes wrong
	var status = form.querySelector(".form-status");
	var submit = form.querySelector('button[type="submit"]');
	var message = form.querySelector("#c-message");
	var count = form.querySelector("#c-message-count");
	var max = message.maxLength;
	// Shows how many characters are left: grey, then yellow from 500 left,
	// red from 100 left. Only the red stage is announced to screen readers,
	// so they don't read out every keystroke.
	function updateCount() {
		var left = max - message.value.length;
		count.textContent = left === 1 ? "1 character left" : left + " characters left";
		var danger = left <= 100;
		count.classList.toggle("is-warn", left <= 500 && !danger);
		count.classList.toggle("is-danger", danger);
		message.classList.toggle("is-full", left === 0);
		if (danger) count.setAttribute("aria-live", "polite");
		else count.removeAttribute("aria-live");
	}
	message.addEventListener("input", updateCount);
	form.addEventListener("reset", function () {
		setTimeout(function () {
			updateCount();
			resetChecks();
		}, 0);
	});

	// Live checks on the name and email fields. The rules match worker.js.
	// States: "" (neutral), "bad" (red), "warn" (yellow) and "ok" (green).
	var EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
	var EMAIL_BAD_CHARS = /[\s<>()[\]\\,;:"]/;
	var NAME_ALLOWED = /^[\p{L}\p{M} '\u2019.-]+$/u;
	var NAME_LINK = /www\.|https?:/i;
	// Common misspellings of big email providers, and what they should be.
	var TYPOS = {
		"gmial.com": "gmail.com",
		"gmai.com": "gmail.com",
		"gamil.com": "gmail.com",
		"gmal.com": "gmail.com",
		"gnail.com": "gmail.com",
		"gmail.cm": "gmail.com",
		"gmail.om": "gmail.com",
		"hotmial.com": "hotmail.com",
		"hotmal.com": "hotmail.com",
		"hotmai.com": "hotmail.com",
		"hotmail.cm": "hotmail.com",
		"outlok.com": "outlook.com",
		"outllok.com": "outlook.com",
		"outloo.com": "outlook.com",
		"outlook.cm": "outlook.com",
		"yaho.com": "yahoo.com",
		"yahooo.com": "yahoo.com",
		"yahoo.cm": "yahoo.com",
		"iclod.com": "icloud.com",
		"icoud.com": "icloud.com",
		"icloud.cm": "icloud.com",
	};
	var OK = "Looks good";

	function checkName(value) {
		var name = value.trim().replace(/\s+/g, " ");
		if (!name) return { state: "", empty: "Enter your name" };
		if (NAME_LINK.test(name) || !NAME_ALLOWED.test(name)) {
			return { state: "bad", hint: "Use letters only (spaces, - ' and . are fine)" };
		}
		if ((name.match(/\p{L}/gu) || []).length < 2) return { state: "bad", hint: "At least 2 letters" };
		if (name.length > 100) return { state: "bad", hint: "Keep it under 100 characters" };
		return { state: "ok", hint: OK };
	}

	function checkEmail(value) {
		var email = value.trim();
		if (!email) return { state: "", empty: "Enter your email address" };
		var at = email.indexOf("@");
		if (at === -1) return { state: "bad", hint: "Add an @, like name@example.com" };
		if (EMAIL_BAD_CHARS.test(email)) {
			return { state: "bad", hint: "Remove spaces and symbols like , ; : < >" };
		}
		if (email.indexOf("@", at + 1) !== -1) return { state: "bad", hint: "Use only one @" };
		if (at === 0) return { state: "bad", hint: "Add your name before the @, like name@example.com" };
		if (email.length > 254) return { state: "bad", hint: "Keep it under 254 characters" };
		if (!EMAIL_PATTERN.test(email)) return { state: "warn", hint: "Add the end, like .com or .cy" };
		var domain = email.slice(at + 1).toLowerCase();
		if (TYPOS[domain]) {
			var fixed = email.slice(0, at + 1) + TYPOS[domain];
			return { state: "warn", hint: "Did you mean " + fixed + "?", fix: fixed };
		}
		return { state: "ok", hint: OK };
	}

	var live = form.querySelector("#c-field-live");
	var liveTimer = null;
	// Tells screen readers about a field's hint, politely, once typing pauses.
	function announce(text) {
		clearTimeout(liveTimer);
		liveTimer = setTimeout(function () {
			live.textContent = "";
			setTimeout(function () {
				live.textContent = text;
			}, 50);
		}, 700);
	}

	function liveCheck(input, rule) {
		var hint = form.querySelector("#" + input.id + "-hint");
		var field = { input: input, rule: rule, hint: hint, touched: false, shown: "", announced: "" };

		// force: show the state even on the first character (on blur and Send).
		field.update = function (force) {
			var result = rule(input.value);
			var state = result.state;
			// Don't turn red while the visitor is still on their first character.
			if (state === "bad" && !force && !field.touched && input.value.trim().length < 2) state = "";
			var text = state ? result.hint : "";
			if (force && result.empty) {
				state = "bad";
				text = result.empty;
			}
			input.classList.toggle("is-bad", state === "bad");
			input.classList.toggle("is-warn", state === "warn");
			input.classList.toggle("is-ok", state === "ok");
			hint.className = "field-hint" + (state ? " is-" + state : "");
			if (state === "bad") input.setAttribute("aria-invalid", "true");
			else input.removeAttribute("aria-invalid");
			// Rebuild the hint only when it changes, so a click on the
			// "Did you mean" button isn't lost when the field loses focus.
			var key = state + "|" + text;
			if (key !== field.rendered) {
				field.rendered = key;
				renderHint(result, state, text);
			}
			var changed = state !== field.shown;
			field.shown = state;
			field.text = text;
			return { state: state, text: text, changed: changed };
		};

		function renderHint(result, state, text) {
			hint.textContent = "";
			if (result.fix && state === "warn") {
				// "Did you mean …?" as a button that fixes the address.
				var button = document.createElement("button");
				button.type = "button";
				button.className = "suggest";
				button.textContent = text;
				button.addEventListener("click", function () {
					input.value = result.fix;
					field.update(true);
					input.focus();
				});
				hint.appendChild(button);
			} else {
				hint.textContent = text;
			}
		}

		input.addEventListener("input", function () {
			var now = field.update(false);
			if (now.changed && now.text && now.text !== field.announced) {
				field.announced = now.text;
				announce(now.text);
			} else if (!now.text) {
				field.announced = "";
			}
		});
		input.addEventListener("blur", function () {
			if (!input.value.trim()) return;
			field.touched = true;
			var now = field.update(true);
			if (now.state !== "ok" && now.text && now.text !== field.announced) {
				field.announced = now.text;
				announce(now.text);
			}
		});
		field.reset = function () {
			field.touched = false;
			field.announced = "";
			field.update(false);
		};
		return field;
	}

	var checks = [
		liveCheck(form.querySelector("#c-name"), checkName),
		liveCheck(form.querySelector("#c-email"), checkEmail),
	];
	function resetChecks() {
		clearTimeout(liveTimer);
		live.textContent = "";
		checks.forEach(function (field) {
			field.reset();
		});
		message.classList.remove("is-bad");
		message.removeAttribute("aria-invalid");
		updateBlocked();
	}

	// Send button: looks "blocked" until the name and email are valid and
	// there is a message. It stays a normal, focusable button (no disabled
	// attribute); pressing it while blocked shakes it and points to the
	// fields to fix. Animations are skipped with reduced motion (see CSS).
	var blocked = null;
	function readyToSend() {
		return (
			checkName(checks[0].input.value).state === "ok" &&
			checkEmail(checks[1].input.value).state === "ok" &&
			message.value.trim() !== ""
		);
	}
	function replay(className) {
		submit.classList.remove("is-shaking", "is-popping");
		void submit.offsetWidth; // restart the animation
		submit.classList.add(className);
	}
	function updateBlocked() {
		var now = !readyToSend();
		if (now === blocked) return;
		var wasBlocked = blocked;
		blocked = now;
		submit.classList.toggle("is-blocked", now);
		if (now) submit.setAttribute("aria-describedby", "c-send-hint");
		else submit.removeAttribute("aria-describedby");
		if (!now && wasBlocked) replay("is-popping");
		// The fields are fixed now, so the old "check the fields" note goes.
		if (!now && status.textContent === "Please check the highlighted fields.") {
			status.className = "form-status";
			status.textContent = "";
		}
	}
	submit.addEventListener("animationend", function () {
		submit.classList.remove("is-shaking", "is-popping");
	});
	checks.forEach(function (field) {
		field.input.addEventListener("input", updateBlocked);
	});
	message.addEventListener("input", function () {
		if (message.value.trim()) {
			message.classList.remove("is-bad");
			message.removeAttribute("aria-invalid");
		}
		updateBlocked();
	});
	updateBlocked();

	// Autofill: some browsers (notably Safari) fill in fields without an
	// "input" event, so check them again on "change", when the page is shown
	// (also from the back/forward cache) and shortly after load. A filled-in
	// field shows green when valid and red only when it is really invalid.
	// Empty fields are left as they are.
	function syncFields() {
		checks.forEach(function (field) {
			if (field.input.value.trim()) field.update(false);
		});
		if (message.value.trim()) {
			message.classList.remove("is-bad");
			message.removeAttribute("aria-invalid");
		}
		updateCount();
		updateBlocked();
	}
	checks.forEach(function (field) {
		field.input.addEventListener("change", syncFields);
	});
	message.addEventListener("change", syncFields);
	window.addEventListener("pageshow", syncFields);
	window.addEventListener("load", function () {
		setTimeout(syncFields, 500);
	});

	// Cloudflare Turnstile spam check. Its script only loads when the visitor
	// gets close to the form, so other visitors never contact Cloudflare's
	// challenge servers. The widget stays invisible and only runs when the
	// visitor presses Send. Its box appears only if Cloudflare needs the
	// visitor to tick a check.
	var box = form.querySelector("#c-turnstile");
	var label = submit.querySelector(".button-label");
	var widgetId = null;
	var check = "idle"; // idle, loading, ready or failed
	var busy = false;
	var themeChanged = false;
	var pending = null; // { resolve, reject } while waiting for a token
	var timer = null;
	var whenReady = [];
	var script = null; // the Turnstile <script> tag, once added
	var retries = 0; // automatic retries after a failure, this page load
	var MAX_RETRIES = 2;
	var TOKEN_TIMEOUT_MS = 30000;
	var MESSAGES = {
		failed: "The spam check couldn't load. Please email me at " + directEmail + ".",
		timeout: "The spam check took too long. Please try again, or email me at " + directEmail + ".",
		interact: "Please tick the quick check below to send your message.",
		retrying: "Retrying the spam check…",
	};

	function widgetTheme() {
		var theme = document.documentElement.dataset.theme;
		return theme === "dark" || theme === "light" ? theme : "auto";
	}
	function settle(error, value) {
		clearTimeout(timer);
		timer = null;
		if (!pending) return;
		var done = pending;
		pending = null;
		if (error) done.reject(new Error(error));
		else done.resolve(value);
	}
	function startTimer() {
		clearTimeout(timer);
		timer = setTimeout(function () {
			settle("timeout");
		}, TOKEN_TIMEOUT_MS);
	}
	function showBox(show) {
		box.classList.toggle("is-interactive", show);
	}
	function renderWidget() {
		if (widgetId !== null) window.turnstile.remove(widgetId);
		widgetId = window.turnstile.render(box, {
			sitekey: box.dataset.sitekey,
			action: "contact",
			theme: widgetTheme(),
			// "flexible" fills the form's width but needs at least 300px.
			size: form.clientWidth < 300 ? "compact" : "flexible",
			appearance: "interaction-only",
			execution: "execute",
			callback: function (token) {
				settle(null, token);
			},
			"error-callback": function () {
				check = "failed";
				settle("failed");
			},
			"expired-callback": function () {
				if (widgetId !== null) window.turnstile.reset(widgetId);
			},
			// Cloudflare wants the visitor to tick a box: show it, and wait for
			// them without a time limit. The 30 seconds start again afterwards.
			"before-interactive-callback": function () {
				showBox(true);
				clearTimeout(timer);
				status.className = "form-status";
				status.textContent = MESSAGES.interact;
			},
			"after-interactive-callback": function () {
				showBox(false);
				if (pending) {
					startTimer();
					status.textContent = "Sending your message…";
				}
			},
		});
	}
	window.contactTurnstileReady = function () {
		check = "ready";
		renderWidget();
		whenReady.splice(0).forEach(function (go) {
			go();
		});
	};
	function loadCheck() {
		if (check !== "idle") return;
		check = "loading";
		script = document.createElement("script");
		script.src =
			"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=contactTurnstileReady";
		script.async = true;
		script.defer = true;
		script.onerror = function () {
			check = "failed";
			settle("failed");
		};
		document.head.appendChild(script);
	}
	if ("IntersectionObserver" in window) {
		var near = new IntersectionObserver(
			function (entries) {
				if (entries.some(function (entry) { return entry.isIntersecting; })) {
					near.disconnect();
					loadCheck();
				}
			},
			{ rootMargin: "600px 0px" },
		);
		near.observe(form);
	} else {
		loadCheck();
	}
	form.addEventListener("focusin", loadCheck);

	// After a failure, starts the check again: a fresh widget if Cloudflare's
	// script is there, otherwise a fresh copy of the script.
	function retryCheck() {
		retries++;
		settle("cancelled");
		if (window.turnstile) {
			check = "loading";
			if (widgetId !== null) {
				try {
					window.turnstile.remove(widgetId);
				} catch (_) {}
				widgetId = null;
			}
			try {
				renderWidget();
				check = "ready";
			} catch (_) {
				widgetId = null;
				check = "failed";
			}
		} else {
			if (script) script.remove();
			script = null;
			check = "idle";
			loadCheck();
		}
	}
	// Match the widget to the site's light or dark theme when it changes
	// (after the current message is sent, if one is on its way).
	new MutationObserver(function () {
		if (widgetId === null) return;
		if (busy) themeChanged = true;
		else renderWidget();
	}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

	// Runs the check and resolves with a fresh token, or rejects with
	// "failed" or "timeout".
	function getToken() {
		return new Promise(function (resolve, reject) {
			if (check === "failed") return reject(new Error("failed"));
			pending = { resolve: resolve, reject: reject };
			startTimer();
			function run() {
				if (!pending) return;
				try {
					window.turnstile.execute(widgetId);
				} catch (_) {
					check = "failed";
					settle("failed");
				}
			}
			if (widgetId !== null) run();
			else {
				whenReady.push(run);
				loadCheck();
			}
		});
	}

	function setLoading(on) {
		busy = on;
		if (on) submit.classList.remove("is-blocked");
		submit.disabled = on;
		submit.classList.toggle("is-loading", on);
		if (on) submit.setAttribute("aria-busy", "true");
		else submit.removeAttribute("aria-busy");
		label.textContent = on ? "Sending…" : "Send message";
	}

	form.addEventListener("submit", async function (event) {
		event.preventDefault();
		if (busy) return;
		// The form has novalidate, so these checks replace the browser's own.
		var firstBad = null;
		checks.forEach(function (field) {
			field.touched = true;
			var now = field.update(true);
			if (!firstBad && (now.state === "bad" || now.state === "warn")) firstBad = field.input;
		});
		var noMessage = !message.value.trim();
		message.classList.toggle("is-bad", noMessage);
		if (noMessage) message.setAttribute("aria-invalid", "true");
		else message.removeAttribute("aria-invalid");
		if (!firstBad && noMessage) firstBad = message;
		if (firstBad) {
			replay("is-shaking");
			status.className = "form-status is-error";
			status.textContent = "Please check the highlighted fields.";
			firstBad.focus();
			return;
		}
		// The spam check failed earlier: try it again, at most MAX_RETRIES
		// times per page load, so a blocked visitor doesn't hammer Cloudflare.
		var retrying = false;
		if (check === "failed") {
			if (retries >= MAX_RETRIES) {
				status.className = "form-status is-error";
				status.textContent = MESSAGES.failed;
				return;
			}
			retrying = true;
			retryCheck();
		}
		var hadFocus = document.activeElement === submit;
		setLoading(true);
		status.className = "form-status";
		status.textContent = retrying ? MESSAGES.retrying : "Sending your message…";
		try {
			var spamToken;
			try {
				spamToken = await getToken();
			} catch (error) {
				throw new Error(error.message === "timeout" ? MESSAGES.timeout : MESSAGES.failed);
			}
			if (retrying) status.textContent = "Sending your message…";
			var data = new FormData(form);
			data.set("cf-turnstile-response", spamToken);
			var response = await fetch(form.action, {
				method: "POST",
				body: data,
				headers: { Accept: "application/json" },
			});
			var result = {};
			try {
				result = await response.json();
			} catch (_) {}
			if (!response.ok || !result.success) {
				throw new Error(result.error || "The message could not be sent. Please email me at " + directEmail + ".");
			}
			form.reset();
			updateCount();
			resetChecks();
			status.className = "form-status is-success";
			status.textContent = "Message sent. I'll reply to the email address you gave.";
		} catch (error) {
			status.className = "form-status is-error";
			status.textContent =
				error instanceof TypeError
					? "Couldn't reach the server. Check your connection and try again, or email me at " + directEmail + "."
					: error.message;
		} finally {
			settle("cancelled");
			setLoading(false);
			showBox(false);
			// A token works only once, so the next message gets a fresh check.
			if (widgetId !== null) {
				if (themeChanged) renderWidget();
				else window.turnstile.reset(widgetId);
			}
			themeChanged = false;
			if (hadFocus) submit.focus();
		}
	});
})();
