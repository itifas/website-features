// Theme button: starts from the saved choice, otherwise the system setting.
// The small script in <head> sets the theme before the first paint; this keeps
// the button in step, saves the choice and follows changes made elsewhere.
"use strict";
(function () {
	var KEY = "site-theme"; // the same name as in the <head> script
	var root = document.documentElement;
	var button = document.querySelector(".theme");
	var system = window.matchMedia("(prefers-color-scheme: dark)");
	var meta = document.querySelector('meta[name="theme-color"]');
	var saved = null;
	try {
		saved = localStorage.getItem(KEY);
	} catch (_) {}
	if (saved !== "light" && saved !== "dark") saved = null;
	function apply(theme) {
		root.dataset.theme = theme;
		var dark = theme === "dark";
		button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
		// Colours the browser's own bar on phones like the page.
		if (meta) meta.content = getComputedStyle(root).getPropertyValue("--page").trim();
	}
	function current() {
		return saved || (system.matches ? "dark" : "light");
	}
	apply(current());
	button.addEventListener("click", function () {
		saved = root.dataset.theme === "dark" ? "light" : "dark";
		apply(saved);
		try {
			localStorage.setItem(KEY, saved);
		} catch (_) {}
	});
	// The system setting changed: follow it, unless the visitor has chosen.
	system.addEventListener("change", function () {
		if (!saved) apply(current());
	});
	// The visitor pressed the button in another tab.
	window.addEventListener("storage", function (event) {
		if (event.key !== KEY) return;
		saved = event.newValue === "light" || event.newValue === "dark" ? event.newValue : null;
		apply(current());
	});
})();
