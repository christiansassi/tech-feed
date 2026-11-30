/**
 * Models page runtime for Tech Feed.
 *
 * Read `index.json` next to the page, then the `site/latest.json` file of every
 * lab that has one (written by the Raspberry updater), and list each model as a
 * dotted-leader line grouped by the month of release, newest first. The
 * "Following N labs" button opens a layer (from `section.js`) whose chips choose
 * which labs the list shows; the choice is kept in the browser. Load after
 * `landing.js` (background and argument checks) and `section.js` (shared helpers).
 */

const ICONS = new Map();

// Browser storage key of the labs the visitor hid; hidden ones are saved, so a lab added later shows by default.
const HIDDEN_KEY = "tech-feed:hidden-labs";

// Arrow to the home page of a lab, drawn with the thin stroke of the home link chevron.
const HOME_ARROW = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 8 8 2M3.5 2H8v4.5"/></svg>';

/**
 * Format a Unix timestamp as a short UTC date, with the time unless it is exactly midnight.
 *
 * Sources that publish only the day are stored as midnight UTC, so a midnight
 * time carries no information and is left out.
 *
 * @param {number} seconds Unix timestamp in seconds.
 * @returns {string} Text such as "Nov 25 11:09" or "Nov 19".
 */
function formatWhen(seconds) {
	if (!Number.isInteger(seconds)) {
		throw new TypeError("seconds must be an integer");
	}

	const when = new Date(seconds * 1000);
	const day = when.toLocaleDateString("en-US", {month: "short", day: "2-digit", timeZone: "UTC"});

	if (seconds % DAY_SECONDS === 0) {
		return day;
	}

	return `${day} ${when.toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit", timeZone: "UTC"})}`;
}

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

/**
 * Load the models of every lab of the index that has a site file.
 *
 * @param {?object} index Parsed `index.json`, or null when it could not be read.
 * @returns {Promise<Array<{lab: {slug: string, label: string}, model: {slug: string, label: string, date: ?number, url: ?string}}>>} One entry per model, newest first, undated models last.
 */
async function loadModels(index) {
	if (index !== null && typeof index !== "object") {
		throw new TypeError("index must be an object or null");
	}

	if (!index || !Array.isArray(index.labs)) {
		return [];
	}

	const files = await Promise.all(index.labs.map((lab) => (lab.site ? getJson(lab.site) : null)));
	const entries = [];

	files.forEach((file, position) => {

		if (!file || !Array.isArray(file.models)) {
			return;
		}

		const lab = {slug: index.labs[position].slug, label: index.labs[position].label};

		for (const model of file.models) {
			entries.push({lab, model});
		}
	});

	return entries.sort((a, b) => (b.model.date || 0) - (a.model.date || 0));
}

/**
 * Build the message shown when there are no models to list.
 *
 * @returns {HTMLDivElement} Empty state block.
 */
function emptyState() {
	const block = element("div", "empty");

	block.append(element("span", "empty-label", "The frontier is quiet"), element("p", "empty-text", "Somewhere, the next model is still training."));

	return block;
}

// Rows drawn at once when the page opens, then per frame: drawing all the lines in one go blocked the page for over a second.
const FIRST_ROWS = 60;

const ROWS_PER_FRAME = 60;

/**
 * Render the model lines, grouped by month, into a container: the first lines at once, the rest a block per frame.
 *
 * @param {HTMLElement} container Element that receives the month groups.
 * @param {Array<{lab: object, model: object}>} entries Models from `loadModels`.
 * @returns {Promise<void>} Resolves when every line is in the page; the first FIRST_ROWS are there when the call returns.
 */
function renderModels(container, entries) {
	requireInstance("container", container, HTMLElement);

	if (!Array.isArray(entries)) {
		throw new TypeError("entries must be an array");
	}

	container.replaceChildren();

	if (!entries.length) {
		container.append(emptyState());
		return Promise.resolve();
	}

	let rows = null;
	let current = "";

	const add = ({lab, model}) => {
		const month = Number.isInteger(model.date) ? monthOf(model.date) : "Undated";

		if (month !== current) {
			current = month;
			rows = element("div", "rows");
			container.append(element("div", "month", month), rows);
		}

		const row = rowElement(model.url);
		const when = Number.isInteger(model.date) ? formatWhen(model.date) : "";

		row.dataset.lab = lab.slug;
		row.classList.toggle("filtered", HIDDEN_LABS.has(lab.slug));
		row.append(labIcon(lab.slug), element("span", "model", model.label), element("span", "dots"), element("span", "lab", lab.label), element("span", "day", when));
		rows.append(row);
	};

	entries.slice(0, FIRST_ROWS).forEach(add);

	return (async () => {

		for (let start = FIRST_ROWS; start < entries.length; start += ROWS_PER_FRAME) {
			await new Promise((resolve) => requestAnimationFrame(resolve));
			entries.slice(start, start + ROWS_PER_FRAME).forEach(add);
		}
	})();
}

/**
 * Return the slugs of the labs hidden in this browser.
 *
 * @returns {Set<string>} Lab slugs; empty when nothing is saved or storage is blocked.
 */
function loadHiddenLabs() {
	try {
		const saved = JSON.parse(localStorage.getItem(HIDDEN_KEY) || "[]");

		return new Set(Array.isArray(saved) ? saved.filter((slug) => typeof slug === "string") : []);
	} catch {
		return new Set();
	}
}

// Slugs of the hidden labs, read once when the page opens.
const HIDDEN_LABS = loadHiddenLabs();

/**
 * Save the hidden labs in this browser.
 *
 * @returns {void}
 */
function saveHiddenLabs() {
	try {
		localStorage.setItem(HIDDEN_KEY, JSON.stringify([...HIDDEN_LABS]));
	} catch {
		// Storage can be blocked (private mode); the choice then lasts until the page closes.
	}
}

/**
 * Show only the rows of the labs that are not hidden, drop the months left empty, and show the empty state when no row is left.
 *
 * @param {HTMLElement} container Element that holds the model rows.
 * @returns {void}
 */
function applyLabFilter(container) {
	requireInstance("container", container, HTMLElement);

	for (const row of container.querySelectorAll(".row")) {
		row.classList.toggle("filtered", HIDDEN_LABS.has(row.dataset.lab));
	}

	for (const rows of container.querySelectorAll(".rows")) {
		const empty = !rows.querySelector(".row:not(.filtered)");

		rows.classList.toggle("filtered", empty);
		rows.previousElementSibling.classList.toggle("filtered", empty);
	}

	let quiet = container.querySelector(".empty.no-labs");

	if (!quiet) {
		quiet = emptyState();
		quiet.classList.add("no-labs");
		container.append(quiet);
	}

	// The empty state shows only when there are models and every one of them is hidden.
	quiet.hidden = !container.querySelector(".row") || Boolean(container.querySelector(".row:not(.filtered)"));
}

/**
 * Fill the Labs layer with one chip per lab: a click shows or hides the models of the lab, and the arrow in the chip opens its home page. "Show all" and "Hide all" act on every lab.
 *
 * @param {?object} index Parsed `index.json`, or null when it could not be read.
 * @param {HTMLElement} container Element that holds the model rows.
 * @returns {void}
 */
function renderLabFilter(index, container) {
	if (index !== null && typeof index !== "object") {
		throw new TypeError("index must be an object or null");
	}

	requireInstance("container", container, HTMLElement);

	const trigger = document.querySelector(".follow-trigger");
	const chips = document.querySelector(".follow-layer .chips");
	const bulk = document.querySelector(".follow-layer .bulk");

	if (!trigger || !chips) {
		return;
	}

	if (!index || !Array.isArray(index.labs)) {
		trigger.closest(".following").remove();
		return;
	}

	const labs = index.labs.slice().sort((a, b) => a.label.localeCompare(b.label, "en", {sensitivity: "base"}));

	labs.forEach((lab, position) => {
		const chip = element("span", "chip pick");
		const toggle = element("button", "toggle");
		const home = element("a", "home");

		chip.dataset.lab = lab.slug;
		chip.style.setProperty("--k", position);
		toggle.type = "button";
		toggle.append(labIcon(lab.slug), element("span", "", lab.label));
		home.href = typeof lab.home === "string" ? lab.home : "#";
		home.target = "_blank";
		home.rel = "noopener";
		home.innerHTML = HOME_ARROW;
		home.setAttribute("aria-label", `${lab.label} home page`);
		chip.append(toggle, home);
		chips.append(chip);
	});

	const refresh = () => {
		for (const chip of chips.querySelectorAll(".chip")) {
			const shown = !HIDDEN_LABS.has(chip.dataset.lab);

			chip.classList.toggle("on", shown);
			chip.querySelector(".toggle").setAttribute("aria-pressed", String(shown));
		}

		saveHiddenLabs();
		applyLabFilter(container);
	};

	// Clicks on a chip or on the bulk actions stay in the layer, which otherwise closes on any click that is not a link.
	chips.addEventListener("click", (event) => {
		const chip = event.target.closest(".chip");

		if (!chip || event.target.closest(".home")) {
			return;
		}

		event.stopPropagation();

		if (!HIDDEN_LABS.delete(chip.dataset.lab)) {
			HIDDEN_LABS.add(chip.dataset.lab);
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

			HIDDEN_LABS.clear();

			if (button.dataset.all === "hide") {
				labs.forEach((lab) => HIDDEN_LABS.add(lab.slug));
			}

			refresh();
		});
	}

	refresh();
	trigger.textContent = `${labs.length} labs`;
	trigger.closest(".following").classList.remove("pending");
}

/**
 * Show the lab names only when every row has room for its icon, full model name, lab name and date; otherwise drop the lab names and keep the icons.
 *
 * The choice is the same for all rows, so the list never mixes rows with and
 * without names. The dots take whatever width is left in either case.
 *
 * @param {HTMLElement} container Element that holds the model rows.
 * @returns {void}
 */
function fitLabNames(container) {
	requireInstance("container", container, HTMLElement);

	container.classList.remove("icons-only");

	const width = (node) => node.getBoundingClientRect().width;

	const overflows = [...container.querySelectorAll(".row")].some((row) => {
		const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
		const model = row.querySelector(".model");
		const needed = width(row.querySelector(".icon")) + width(row.querySelector(".lab")) + model.scrollWidth + width(row.querySelector(".day")) + 4 * gap;

		return needed > row.clientWidth + 0.5;
	});

	container.classList.toggle("icons-only", overflows);
}

/**
 * Run `fitLabNames` now, when the web fonts finish loading, and whenever the width of the list changes.
 *
 * @param {HTMLElement} container Element that holds the model rows.
 * @returns {void}
 */
function watchLabNames(container) {
	requireInstance("container", container, HTMLElement);

	let last = -1;

	const observer = new ResizeObserver(([entry]) => {

		if (entry.contentRect.width !== last) {
			last = entry.contentRect.width;
			fitLabNames(container);
		}
	});

	observer.observe(container);
	document.fonts.ready.then(() => fitLabNames(container));
}

document.addEventListener("DOMContentLoaded", async () => {
	const container = document.querySelector(".months");
	const index = await getJson("index.json");

	bindFollowing();

	if (container) {
		const rest = renderModels(container, await loadModels(index));

		renderLabFilter(index, container);

		// The first lines are in: they start their entrance and the loading blob goes; the lab names are fitted once every line is there.
		cascade(container);
		hideLoader();
		await rest;
		applyLabFilter(container);
		watchLabNames(container);
	}

	hideLoader();
});
