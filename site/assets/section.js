/**
 * Helpers shared by the section pages (Models, Conferences): dates, elements,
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
 * Each month gets its position (`--g`) and each element its position inside
 * its month (`--j`); `section.css` turns them into animation delays, so the
 * months open one after the other and their rows follow.
 *
 * @param {HTMLElement} container List container.
 * @returns {void}
 */
function cascade(container) {
	requireInstance("container", container, HTMLElement);

	let group = -1;
	let position = 0;

	for (const node of container.querySelectorAll(".month, .row")) {

		if (node.classList.contains("month")) {
			group += 1;
			position = 0;
		}

		node.style.setProperty("--g", group);
		node.style.setProperty("--j", position);
		position += 1;
	}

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

/**
 * Fill the chips of the Following layer, in alphabetical order, and the count on its button.
 *
 * Followed entries get the `on` class; the button shows how many there are,
 * followed by `noun`. With no entries (the index could not be read) the
 * "Following" part of the update line is removed instead.
 *
 * @param {?Array<{label: string, on: boolean, icon: ?Node, url: ?string}>} entries Chips to show, each linking to its home page when it has a `url`, or null when the index is missing.
 * @param {string} noun Plural word after the count, such as "labs".
 * @returns {void}
 */
function renderFollowing(entries, noun) {
	if (entries !== null && !Array.isArray(entries)) {
		throw new TypeError("entries must be an array or null");
	}

	requireText("noun", noun);

	const trigger = document.querySelector(".follow-trigger");
	const chips = document.querySelector(".follow-layer .chips");

	if (!trigger || !chips) {
		return;
	}

	if (entries === null) {
		trigger.closest(".following").remove();
		return;
	}

	const sorted = entries.slice().sort((a, b) => a.label.localeCompare(b.label, "en", {sensitivity: "base"}));

	sorted.forEach((entry, position) => {
		const chip = element(entry.url ? "a" : "span", entry.on ? "chip on" : "chip");

		// A chip with a home page links to it in a new tab, as every external link of the site.
		if (entry.url) {
			chip.href = entry.url;
			chip.target = "_blank";
			chip.rel = "noopener";
		}

		chip.style.setProperty("--k", position);

		if (entry.icon) {
			chip.append(entry.icon);
		}

		chip.append(element("span", "", entry.label));
		chips.append(chip);
	});

	trigger.textContent = `${entries.filter((entry) => entry.on).length} ${noun}`;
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
 * and stores them as CSS variables: `.home-link` subtracts the offsets, and its
 * chevron takes the height of the letters.
 *
 * @returns {void}
 */
function placeHomeLink() {
	const link = document.querySelector(".home-link");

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

	link.style.setProperty("--gutter", `${gutter}px`);
	link.style.setProperty("--cap-gap", `${capGap}px`);
	link.style.setProperty("--ink-gap", `${inkGap}px`);
	link.style.setProperty("--text-height", `${height}px`);

	const chevron = link.querySelector("svg");

	// The chevron top is the top of the letters, so its rendered position gives the exact gap above them.
	if (chevron) {
		link.style.setProperty("--cap-gap", `${chevron.getBoundingClientRect().top - link.getBoundingClientRect().top}px`);
	}
}

document.addEventListener("DOMContentLoaded", () => {
	placeHomeLink();
	document.fonts.ready.then(placeHomeLink);
	window.addEventListener("resize", placeHomeLink);
});

document.addEventListener("DOMContentLoaded", showUpdated);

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
			ring.style.setProperty("--size", link.style.getPropertyValue("--text-height") || "0.9rem");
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
