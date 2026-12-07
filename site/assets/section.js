/**
 * Helpers shared by the section pages (Models, Conferences, This week): dates, elements,
 * JSON downloads and list rows. Load after `landing.js`, which provides the
 * argument checks, and before the script of the page.
 */

const DAY_SECONDS = 86400;

/**
 * Return the month heading of a Unix timestamp.
 *
 * @param {number} seconds Unix timestamp in seconds.
 * @returns {string} Month and year in UTC, such as "November 2026".
 */
function monthOf(seconds) {
	if (!Number.isInteger(seconds)) {
		throw new TypeError("seconds must be an integer");
	}

	return new Date(seconds * 1000).toLocaleDateString("en-US", {month: "long", year: "numeric", timeZone: "UTC"});
}

/**
 * Create an element with a class name and optional text.
 *
 * @param {string} tag Tag name.
 * @param {string} className Class attribute.
 * @param {string} [text] Text content.
 * @returns {HTMLElement} New element.
 */
function element(tag, className, text) {
	requireText("tag", tag);

	const node = document.createElement(tag);

	node.className = className;

	if (text !== undefined) {
		node.textContent = text;
	}

	return node;
}

/**
 * Download a JSON file, returning null when it is missing or invalid.
 *
 * @param {string} url Absolute or page-relative URL.
 * @returns {Promise<?object>} Parsed JSON, or null.
 */
async function getJson(url) {
	requireText("url", url);

	try {
		const response = await fetch(url, {cache: "no-store"});

		return response.ok ? await response.json() : null;
	} catch {
		return null;
	}
}

/**
 * Append a row to a month group and record how many rows the group holds.
 *
 * Month groups off screen are not drawn (`content-visibility` in section.css);
 * until a group is drawn once, its height is estimated from this count.
 *
 * @param {HTMLElement} rows The `.rows` element of a month.
 * @param {HTMLElement} row Row to append, from `rowElement`.
 * @returns {void}
 */
function appendRow(rows, row) {
	requireInstance("rows", rows, HTMLElement);
	requireInstance("row", row, HTMLElement);

	rows.append(row);
	rows.style.setProperty("--count", String(rows.childElementCount));
}

/**
 * Create a list row: a link that opens in a new tab when there is a URL, a plain block otherwise.
 *
 * @param {?string} url Target of the row, or null.
 * @returns {HTMLElement} Row element with the `row` class.
 */
function rowElement(url) {
	if (url !== null && url !== undefined && typeof url !== "string") {
		throw new TypeError("url must be a string or null");
	}

	const row = element(url ? "a" : "div", "row");

	if (url) {
		row.href = url;
		row.target = "_blank";
		row.rel = "noopener";
	}

	return row;
}

/**
 * Number the month headers and rows of a list for the cascade entrance.
 *
 * The elements on screen get their position in reading order (`--k`), which
 * `section.css` turns into animation delays, so they enter one after the other
 * from the top. The ones below the window, and the rows added later, take the
 * last position (`--last` on the container) and enter with the last element on
 * screen, since their order cannot be seen.
 *
 * @param {HTMLElement} container List container.
 * @returns {void}
 */
function cascade(container) {
	requireInstance("container", container, HTMLElement);

	let position = 0;

	for (const node of container.querySelectorAll(".month, .row")) {

		// Rows hidden by a filter take no position, so the shown ones follow each other without pauses.
		if (!node.getClientRects().length) {
			continue;
		}

		if (node.getBoundingClientRect().top > window.innerHeight) {
			break;
		}

		node.style.setProperty("--k", position);
		position += 1;
	}

	container.style.setProperty("--last", position);
	container.classList.add("cascade");
}

/**
 * Fill every `.updated` element with the time its index file was generated, in the time zone of the visitor.
 *
 * The index is rewritten each time the sources are read, so this is the time of
 * the last data check. Elements whose index cannot be read are removed. The line
 * that holds them stays hidden until then, so it appears once and complete.
 *
 * @returns {Promise<void>} Resolves when every element is filled or removed.
 */
async function showUpdated() {
	for (const node of document.querySelectorAll(".updated[data-index]")) {
		const line = node.closest(".meta");
		const index = await getJson(node.dataset.index);

		if (!index || !Number.isInteger(index.generated_at)) {
			node.remove();
		} else {
			const when = new Date(index.generated_at * 1000);
			const day = when.toLocaleDateString("en-US", {month: "short", day: "numeric"});
			const time = when.toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"});

			node.textContent = `Updated ${day}, ${time}`;
			// The time of the data on screen, which watchForUpdates compares with the server.
			node.dataset.generated = String(index.generated_at);
		}

		if (line) {
			line.classList.add("ready");
		}
	}
}

// Arrow to the home page in a filter chip, drawn with the thin stroke of the home link chevron.
const HOME_ARROW = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 8 8 2M3.5 2H8v4.5"/></svg>';

/**
 * Return the keys hidden in this browser under a storage key.
 *
 * @param {string} storageKey Browser storage key, such as "tech-feed:hidden-labs".
 * @returns {Set<string>} Hidden keys; empty when nothing is saved or storage is blocked.
 */
function loadHidden(storageKey) {
	requireText("storageKey", storageKey);

	try {
		const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");

		return new Set(Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : []);
	} catch {
		return new Set();
	}
}

/**
 * Save the hidden keys in this browser under a storage key.
 *
 * @param {string} storageKey Browser storage key, such as "tech-feed:hidden-labs".
 * @param {Set<string>} hidden Keys to save.
 * @returns {void}
 */
function saveHidden(storageKey, hidden) {
	requireText("storageKey", storageKey);
	requireInstance("hidden", hidden, Set);

	try {
		localStorage.setItem(storageKey, JSON.stringify([...hidden]));
	} catch {
		// Storage can be blocked (private mode); the choice then lasts until the page closes.
	}
}

/**
 * Hide the rows whose `data-key` is in `hidden` or that fail `keep`, drop the months left empty, and show `quiet` when there are rows and every one of them is hidden.
 *
 * @param {HTMLElement} container Element that holds the month groups of `.row` lines.
 * @param {Set<string>} hidden Keys of the hidden rows.
 * @param {HTMLElement} quiet Empty state shown when no row is left.
 * @param {function(HTMLElement): boolean} [keep] Test that a row must also pass to stay shown; every row passes when it is left out.
 * @returns {void}
 */
function filterMonths(container, hidden, quiet, keep = () => true) {
	requireInstance("container", container, HTMLElement);
	requireInstance("hidden", hidden, Set);
	requireInstance("quiet", quiet, HTMLElement);

	if (typeof keep !== "function") {
		throw new TypeError("keep must be a function");
	}

	for (const row of container.querySelectorAll(".row")) {
		row.classList.toggle("filtered", hidden.has(row.dataset.key) || !keep(row));
	}

	for (const rows of container.querySelectorAll(".rows")) {
		const empty = !rows.querySelector(".row:not(.filtered)");

		rows.classList.toggle("filtered", empty);
		rows.previousElementSibling.classList.toggle("filtered", empty);
	}

	// With no rows at all the page keeps its own empty state.
	if (container.querySelector(".row")) {
		quiet.hidden = Boolean(container.querySelector(".row:not(.filtered)"));
	}
}

/**
 * Move the thumb of a segmented control (`.segmented`) under one option.
 *
 * @param {HTMLElement} control The `.segmented` element.
 * @param {HTMLButtonElement} button Option the thumb moves to.
 * @param {boolean} animate Whether the move is animated; false places it at once.
 * @returns {void}
 */
function placeThumb(control, button, animate) {
	requireInstance("control", control, HTMLElement);
	requireInstance("button", button, HTMLButtonElement);

	if (typeof animate !== "boolean") {
		throw new TypeError("animate must be a boolean");
	}

	const left = button.offsetLeft;
	const forward = left > Number.parseFloat(control.style.getPropertyValue("--left") || "0");

	control.classList.toggle("still", !animate);

	// The edge on the side of the move leaves first and the other follows.
	control.style.setProperty("--left-delay", forward ? "0.08s" : "0s");
	control.style.setProperty("--right-delay", forward ? "0s" : "0.08s");
	control.style.setProperty("--left", `${left}px`);
	control.style.setProperty("--right", `${control.clientWidth - left - button.offsetWidth}px`);

	if (!animate) {
		void control.offsetWidth;
		control.classList.remove("still");
	}
}

/**
 * Fill the Following layer with filter chips, in alphabetical order: a click on a chip shows or hides its entries, the arrow in the chip opens its home page, and "Show all" and "Hide all" act on every chip that is not locked.
 *
 * Locked chips (entries the feed does not follow) stay off and do not toggle.
 * The choice is saved under `storageKey` and `apply` runs after every change
 * and once at the start. With no entries (the index could not be read) the
 * "Following" part of the update line is removed instead.
 *
 * @param {?Array<{key: string, label: string, icon: ?Node, url: ?string, locked: ?boolean}>} entries Chips to show, or null when the index is missing.
 * @param {string} noun Plural word after the count on the button, such as "labs".
 * @param {Set<string>} hidden Keys of the hidden entries, changed in place.
 * @param {string} storageKey Browser storage key of `hidden`.
 * @param {function(): void} apply Function that shows and hides the entries of the page.
 * @returns {void}
 */
function renderFilterChips(entries, noun, hidden, storageKey, apply) {
	if (entries !== null && !Array.isArray(entries)) {
		throw new TypeError("entries must be an array or null");
	}

	requireText("noun", noun);
	requireInstance("hidden", hidden, Set);
	requireText("storageKey", storageKey);

	if (typeof apply !== "function") {
		throw new TypeError("apply must be a function");
	}

	const trigger = document.querySelector(".follow-trigger");
	const chips = document.querySelector(".follow-layer .chips");
	const bulk = document.querySelector(".follow-layer .bulk");

	if (!trigger || !chips) {
		return;
	}

	if (entries === null) {
		trigger.closest(".following").remove();
		return;
	}

	const sorted = entries.slice().sort((a, b) => a.label.localeCompare(b.label, "en", {sensitivity: "base"}));
	const open = sorted.filter((entry) => !entry.locked);

	sorted.forEach((entry, position) => {
		const chip = element("span", entry.locked ? "chip pick locked" : "chip pick");
		const toggle = element("button", "toggle");

		chip.dataset.key = entry.key;
		chip.style.setProperty("--k", position);
		toggle.type = "button";
		toggle.disabled = Boolean(entry.locked);

		if (entry.icon) {
			toggle.append(entry.icon);
		}

		toggle.append(element("span", "", entry.label));
		chip.append(toggle);

		if (entry.url) {
			const home = element("a", "home");

			home.href = entry.url;
			home.target = "_blank";
			home.rel = "noopener";
			home.innerHTML = HOME_ARROW;
			home.setAttribute("aria-label", `${entry.label} home page`);
			chip.append(home);
		}

		chips.append(chip);
	});

	const refresh = () => {
		for (const chip of chips.querySelectorAll(".chip:not(.locked)")) {
			const shown = !hidden.has(chip.dataset.key);

			chip.classList.toggle("on", shown);
			chip.querySelector(".toggle").setAttribute("aria-pressed", String(shown));
		}

		saveHidden(storageKey, hidden);
		apply();
	};

	// Clicks on a chip or on the bulk actions stay in the layer, which otherwise closes on any click that is not a link.
	chips.addEventListener("click", (event) => {
		const chip = event.target.closest(".chip");

		if (!chip || event.target.closest(".home")) {
			return;
		}

		event.stopPropagation();

		if (chip.classList.contains("locked")) {
			return;
		}

		if (!hidden.delete(chip.dataset.key)) {
			hidden.add(chip.dataset.key);
		}

		refresh();
	});

	if (bulk) {
		bulk.addEventListener("click", (event) => {
			const button = event.target.closest("button");

			event.stopPropagation();

			if (!button) {
				return;
			}

			hidden.clear();

			if (button.dataset.all === "hide") {
				open.forEach((entry) => hidden.add(entry.key));
			}

			refresh();
		});
	}

	refresh();
	trigger.textContent = `${open.length} ${noun}`;
	trigger.closest(".following").classList.remove("pending");
}

/**
 * Open or close the Following layer, moving the focus into it and back to the button.
 *
 * @param {boolean} open Whether the layer is shown.
 * @returns {void}
 */
function setFollowingOpen(open) {
	if (typeof open !== "boolean") {
		throw new TypeError("open must be a boolean");
	}

	const trigger = document.querySelector(".follow-trigger");
	const layer = document.querySelector(".follow-layer");

	if (!trigger || !layer || layer.classList.contains("open") === open) {
		return;
	}

	layer.classList.toggle("open", open);
	trigger.setAttribute("aria-expanded", String(open));

	(open ? layer : trigger).focus({preventScroll: true});
}

/**
 * Attach the listeners of the Following layer: the button toggles it, and Escape or a click anywhere but a link closes it.
 *
 * @returns {void}
 */
function bindFollowing() {
	const trigger = document.querySelector(".follow-trigger");
	const layer = document.querySelector(".follow-layer");

	if (!trigger || !layer) {
		return;
	}

	trigger.addEventListener("click", () => setFollowingOpen(trigger.getAttribute("aria-expanded") !== "true"));

	layer.addEventListener("click", (event) => {

		if (!event.target.closest("a")) {
			setFollowingOpen(false);
		}
	});

	document.addEventListener("keydown", (event) => {

		if (event.key === "Escape") {
			setFollowingOpen(false);
		}
	});
}

/**
 * Place the home link so that its letters sit 20px from the top and 20px from the left edge of the window.
 *
 * Fixed elements start after the scrollbar space the page reserves on the left
 * (`scrollbar-gutter: stable both-edges`), and a text box starts above and
 * before its letters. This measures both offsets and the height of the letters,
 * and stores them as CSS variables on the root element: `.home-link` subtracts
 * the offsets, its chevron takes the height of the letters, and `.bar-title`
 * takes the same top as the link.
 *
 * @returns {void}
 */
function placeHomeLink() {
	const link = document.querySelector(".home-link");
	const root = document.documentElement;

	if (!link) {
		return;
	}

	const probe = document.createElement("div");

	probe.style.cssText = "position: fixed; left: 0; top: 0; width: 0; height: 0; visibility: hidden";
	document.body.append(probe);

	const gutter = probe.getBoundingClientRect().left;

	probe.remove();

	const style = getComputedStyle(link);
	const context = document.createElement("canvas").getContext("2d");

	// Measured at 1000px and scaled down, since small sizes return whole pixels and the letters would look shorter than they are.
	context.font = `${style.fontWeight} 1000px ${style.fontFamily}`;

	const size = Number.parseFloat(style.fontSize);
	const scale = size / 1000;
	const metrics = context.measureText(link.textContent.trim());
	const ascent = metrics.fontBoundingBoxAscent * scale;
	const descent = metrics.fontBoundingBoxDescent * scale;
	const height = metrics.actualBoundingBoxAscent * scale;

	// With line-height 1 the line box is one font size tall; the font's own ascent and descent are centered in it, and the tallest letter starts below the ascent line.
	const capGap = (size - ascent - descent) / 2 + ascent - height;

	// The chevron, when present, comes first and its stroke reaches the left edge of its box.
	const inkGap = link.querySelector("svg") ? 0 : -metrics.actualBoundingBoxLeft * scale;

	root.style.setProperty("--gutter", `${gutter}px`);
	root.style.setProperty("--cap-gap", `${capGap}px`);
	root.style.setProperty("--ink-gap", `${inkGap}px`);
	root.style.setProperty("--text-height", `${height}px`);

	const chevron = link.querySelector("svg");

	// The chevron top is the top of the letters, so its rendered position gives the exact gap above them.
	if (chevron) {
		root.style.setProperty("--cap-gap", `${chevron.getBoundingClientRect().top - link.getBoundingClientRect().top}px`);
	}
}

document.addEventListener("DOMContentLoaded", () => {
	placeHomeLink();
	document.fonts.ready.then(placeHomeLink);
	window.addEventListener("resize", placeHomeLink);
});

// Pixels the scroll must travel after a change of direction before the bar hides or shows.
const BAR_TURN = 8;

/**
 * Drive the bar of the home link with the scroll.
 *
 * Scrolling down hides the bar and scrolling up shows it again. Once the page
 * title has scrolled under the bar, the body gets `bar-past`, which shows a
 * halo behind the bar and a small copy of the title at its center; both go
 * away when the title is back in view.
 *
 * @returns {void}
 */
function bindScrollBar() {
	const heading = document.querySelector(".ledger h1");

	if (!heading || !document.querySelector(".home-link")) {
		return;
	}

	const halo = element("div", "bar-halo");
	const title = element("div", "bar-title", heading.textContent);

	title.setAttribute("aria-hidden", "true");
	halo.setAttribute("aria-hidden", "true");
	document.body.append(halo, title);

	const classes = document.body.classList;
	let anchor = window.scrollY;

	const update = () => {
		const y = Math.max(0, window.scrollY);

		// Offsets, not the bounding box: they ignore the transform that moves the bar away.
		classes.toggle("bar-past", heading.getBoundingClientRect().bottom < title.offsetTop + title.offsetHeight);

		if (y <= 0) {
			classes.remove("bar-hidden");
			anchor = 0;
			return;
		}

		// The anchor follows the scroll while it keeps its direction, so a turn is measured from where it happened.
		const hidden = classes.contains("bar-hidden");

		anchor = hidden ? Math.max(anchor, y) : Math.min(anchor, y);

		if (Math.abs(y - anchor) > BAR_TURN) {
			classes.toggle("bar-hidden", !hidden);
			anchor = y;
		}
	};

	window.addEventListener("scroll", update, {passive: true});
	update();
}

document.addEventListener("DOMContentLoaded", bindScrollBar);

document.addEventListener("DOMContentLoaded", showUpdated);

// SVG text of each lab icon, by slug, loaded once.
const ICONS = new Map();

/**
 * Create the icon of a lab. The SVG is inserted inline, so color icons keep their
 * colors and the parts drawn with `currentColor` follow the text color.
 *
 * @param {string} slug Lab slug, which is also the icon file name.
 * @returns {HTMLSpanElement} Icon element, filled once the SVG has loaded.
 */
function labIcon(slug) {
	requireText("slug", slug);

	const icon = element("span", "icon");

	icon.setAttribute("aria-hidden", "true");

	if (!ICONS.has(slug)) {
		ICONS.set(slug, fetch(`../assets/icons/${slug}.svg`).then((response) => (response.ok ? response.text() : "")).catch(() => ""));
	}

	ICONS.get(slug).then((svg) => {
		icon.innerHTML = svg;
	});

	return icon;
}

// Tag of each ticket status worth showing.
const TICKET_TAGS = {
	available: "Tickets",
	sold_out: "Sold out",
};

/**
 * Format the days of an edition, such as "Feb 01-05" or "Feb 27-Mar 02".
 *
 * @param {number} start Unix timestamp of the first day, at midnight UTC.
 * @param {number} end Unix timestamp of the last day, at midnight UTC.
 * @returns {string} Short UTC date range, or one day when both are equal.
 */
function formatDays(start, end) {
	if (!Number.isInteger(start) || !Number.isInteger(end)) {
		throw new TypeError("start and end must be integers");
	}

	const first = new Date(start * 1000);
	const last = new Date(end * 1000);
	const day = (date) => date.toLocaleDateString("en-US", {day: "2-digit", timeZone: "UTC"});
	const month = (date) => date.toLocaleDateString("en-US", {month: "short", timeZone: "UTC"});

	if (start === end) {
		return `${month(first)} ${day(first)}`;
	}

	if (month(first) === month(last)) {
		return `${month(first)} ${day(first)}-${day(last)}`;
	}

	return `${month(first)} ${day(first)}-${month(last)} ${day(last)}`;
}

/**
 * Create the icon slot of a row, chip or card from a downloaded favicon: the same square as the lab icons on Models, empty when there is no icon.
 *
 * @param {?string} src Path of the icon file, relative to the page, or null.
 * @returns {HTMLSpanElement} Icon element.
 */
function faviconIcon(src) {
	if (src !== null && typeof src !== "string") {
		throw new TypeError("src must be a string or null");
	}

	const icon = element("span", "icon");

	icon.setAttribute("aria-hidden", "true");

	if (src) {
		const image = element("img", "");

		image.alt = "";
		image.src = src;
		image.draggable = false;
		image.addEventListener("load", () => toneIcon(image), {once: true});
		image.addEventListener("error", () => image.remove(), {once: true});
		icon.append(image);
	}

	return icon;
}

/**
 * Adapt a loaded favicon to the dark page: remove it when it has no visible pixels, and draw it as a light silhouette when it is dark and nearly gray, like the one-color lab icons.
 *
 * @param {HTMLImageElement} image Loaded icon image, served from the same origin as the page.
 * @returns {void}
 */
function toneIcon(image) {
	requireInstance("image", image, HTMLImageElement);

	const side = 32;
	const canvas = document.createElement("canvas");
	const context = canvas.getContext("2d", {willReadFrequently: true});

	canvas.width = side;
	canvas.height = side;

	let pixels;

	try {
		context.drawImage(image, 0, 0, side, side);
		pixels = context.getImageData(0, 0, side, side).data;
	} catch {
		return;
	}

	let visible = 0;
	let light = 0;
	let chroma = 0;

	for (let offset = 0; offset < pixels.length; offset += 4) {
		const [red, green, blue, alpha] = pixels.subarray(offset, offset + 4);

		if (alpha > 20) {
			visible += 1;
			light += (red + green + blue) / 3;
			chroma += Math.max(red, green, blue) - Math.min(red, green, blue);
		}
	}

	if (!visible) {
		image.remove();
		return;
	}

	// Only a dark, nearly gray icon (mean brightness and chroma out of 255) becomes a silhouette; a dark icon in color would lose its drawing.
	image.classList.toggle("dark", light / visible < 60 && chroma / visible < 48);
}

/**
 * Remove the loading blob once the page has drawn its content.
 *
 * @returns {void}
 */
function hideLoader() {
	const loader = document.querySelector(".loader");

	if (loader) {
		loader.remove();
	}
}

// Finger travel, in pixels, that fills the pull-to-refresh ring; the ring itself moves half as far.
const PULL_DISTANCE = 140;

/**
 * Start the refresh: hide everything but the title, show the loading blob and reload the page.
 *
 * @returns {void}
 */
function refreshPage() {
	document.body.classList.add("refreshing");

	const loader = element("img", "loader now");

	// The blob sits next to the stylesheet, whatever the depth of the page.
	loader.src = new URL("loader.webp", document.querySelector('link[href*="section.css"]').href).href;
	loader.alt = "";
	loader.setAttribute("aria-hidden", "true");
	document.body.append(loader);

	// A short pause lets the title stand alone and the blob appear before the page reloads.
	setTimeout(() => location.reload(), 450);
}

/**
 * Attach pull to refresh on touch screens: pulling down from the top of the page fills a ring and fades the page out by the same amount, pushing back undoes both, and a closed ring refreshes the page.
 *
 * The ring is as tall as the letters of the home link and comes down to its line.
 *
 * @returns {void}
 */
function bindPullToRefresh() {
	if (!window.matchMedia("(pointer: coarse)").matches) {
		return;
	}

	const ring = element("div", "pull");

	ring.setAttribute("aria-hidden", "true");
	ring.innerHTML = '<svg viewBox="0 0 36 36"><circle class="track" cx="18" cy="18" r="15"/><circle class="fill" cx="18" cy="18" r="15" pathLength="1"/></svg>';
	document.body.append(ring);

	let start = null;
	let done = false;

	// The page, the home link and the ring all read --pull from the body: 0 at rest, 1 when the ring is closed.
	const show = (progress) => {
		document.body.style.setProperty("--pull", progress.toFixed(3));
		ring.classList.toggle("active", progress > 0);
	};

	document.addEventListener("touchstart", (event) => {
		// Only a pull that starts at the very top, with one finger and no layer open, counts.
		const blocked = window.scrollY > 0 || event.touches.length !== 1 || document.querySelector(".follow-layer.open") || done;
		const link = document.querySelector(".home-link");

		start = blocked ? null : event.touches[0].clientY;

		if (link) {
			ring.style.setProperty("--size", document.documentElement.style.getPropertyValue("--text-height") || "0.9rem");
		}

		document.body.classList.add("pull-dragging");
	}, {passive: true});

	document.addEventListener("touchmove", (event) => {

		if (start === null) {
			return;
		}

		const progress = Math.min(Math.max((event.touches[0].clientY - start) / PULL_DISTANCE, 0), 1);

		// While the finger pulls down the page stays still: only the ring and the fade follow it.
		if (progress > 0) {
			event.preventDefault();
		}

		show(progress);

		if (progress === 1) {
			done = true;
			start = null;
			document.body.classList.remove("pull-dragging");
			ring.classList.add("closed");
			refreshPage();
		}
	}, {passive: false});

	const release = () => {
		document.body.classList.remove("pull-dragging");

		if (done) {
			return;
		}

		start = null;
		show(0);
	};

	document.addEventListener("touchend", release);
	document.addEventListener("touchcancel", release);
}

document.addEventListener("DOMContentLoaded", bindPullToRefresh);

// Time between two checks for newer data on the server, in milliseconds.
const UPDATE_CHECK_MS = 5 * 60 * 1000;

/**
 * Refresh the page when its data was updated on the server after it was opened: check every UPDATE_CHECK_MS and when the tab comes back into view.
 *
 * The check compares the generation time of the page index with the time shown
 * under the title. It waits while the page is hidden or the visitor reads the
 * back of a card or a list, and tries again on the next check.
 *
 * @returns {void}
 */
function watchForUpdates() {
	const node = document.querySelector(".updated[data-index]");

	if (!node) {
		return;
	}

	const check = async () => {
		const seen = Number(node.dataset.generated);
		const busy = document.hidden || document.body.classList.contains("refreshing") || document.querySelector(".flip-card.flipped, .follow-layer.open");

		if (!seen || busy) {
			return;
		}

		// A query string that changes every time gets past the cache of the GitHub Pages CDN as well.
		const index = await getJson(`${node.dataset.index}?t=${Date.now()}`);

		if (index && Number.isInteger(index.generated_at) && index.generated_at > seen) {
			refreshPage();
		}
	};

	setInterval(check, UPDATE_CHECK_MS);
	document.addEventListener("visibilitychange", check);
}

document.addEventListener("DOMContentLoaded", watchForUpdates);
