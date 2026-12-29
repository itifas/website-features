// Drop-downs: once scrolling stops, close the open ones that are
// completely off screen, and keep what is on screen in the same place.
// Without this script they are plain <details> and stay as the visitor left them.
"use strict";
(function () {
	var root = document.documentElement;
	var drops = Array.prototype.slice.call(document.querySelectorAll("details.drop"));
	// Optional: put data-sticky-header on a header that stays on top of the page.
	var header = document.querySelector("[data-sticky-header]");

	function inUse(drop) {
		// Keep a drop-down open while something inside it has focus. Focus on its
		// summary doesn't count: every click leaves it there, and it isn't lost
		// when the drop-down closes.
		var active = document.activeElement;
		return drop.contains(active) && active !== drop.querySelector("summary");
	}

	function tidy() {
		var above = 0;
		var start = window.scrollY;
		// The sticky header hides what is behind it.
		var edge = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
		var closing = drops.filter(function (drop) {
			if (!drop.open || inUse(drop)) return false;
			var box = drop.getBoundingClientRect();
			return box.bottom <= edge || box.top >= window.innerHeight;
		});
		if (!closing.length) return;
		// The browser's own scroll anchoring would correct the position a second time.
		root.style.overflowAnchor = "none";
		closing.forEach(function (drop) {
			var before = drop.getBoundingClientRect();
			drop.classList.add("is-instant");
			drop.open = false;
			var after = drop.getBoundingClientRect();
			drop.classList.remove("is-instant");
			if (before.bottom <= edge) above += before.height - after.height;
		});
		// Counted from the start position: near the end of the page the browser
		// has already moved up a little, because the page got shorter.
		if (above) window.scrollTo({ top: start - above, behavior: "instant" });
		requestAnimationFrame(function () {
			root.style.overflowAnchor = "";
		});
	}

	// Wait until the page is still and nothing is holding it: no finger on the
	// screen and no mouse button on the scrollbar. The "scrollend" event alone
	// is not enough, because it doesn't follow every scroll in every browser.
	var timer = null;
	var touching = false;
	var dragging = false;
	function wait() {
		clearTimeout(timer);
		if (!touching && !dragging) timer = setTimeout(tidy, 250);
	}
	function release() {
		if (!dragging) return;
		dragging = false;
		wait();
	}
	window.addEventListener("scroll", wait, { passive: true });
	window.addEventListener("touchstart", function () {
		touching = true;
		clearTimeout(timer);
	}, { passive: true });
	["touchend", "touchcancel"].forEach(function (type) {
		window.addEventListener(type, function (event) {
			touching = event.touches.length > 0;
			wait();
		}, { passive: true });
	});
	window.addEventListener("pointerdown", function (event) {
		dragging = event.pointerType === "mouse" && event.clientX >= root.clientWidth;
	});
	// Letting go of the scrollbar doesn't always send "pointerup".
	window.addEventListener("pointerup", release);
	window.addEventListener("scrollend", release);
	window.addEventListener("pointermove", function (event) {
		if (!event.buttons) release();
	});
})();
