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
 * @param {function(HTMLElement): boolean} [keep] Filter of the release chart, applied to each line as it is drawn; every line passes when it is left out.
 * @returns {Promise<void>} Resolves when every line is in the page; the first FIRST_ROWS are there when the call returns.
 */
function renderModels(container, entries, keep = () => true) {
	requireInstance("container", container, HTMLElement);

	if (!Array.isArray(entries)) {
		throw new TypeError("entries must be an array");
	}

	if (typeof keep !== "function") {
		throw new TypeError("keep must be a function");
	}

	container.replaceChildren();

	// The rows have no lab names until fitLabNames has measured every row, so the names never show and then go.
	container.classList.add("fitting");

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
			// A month stays hidden until one of its lines shows, so the lines the filter hides never flash in while the list is drawn.
			rows = element("div", "rows filtered");
			container.append(element("div", "month filtered", month), rows);
		}

		const row = rowElement(model.url);
		const when = Number.isInteger(model.date) ? formatWhen(model.date) : "";

		row.dataset.key = lab.slug;

		// The release chart lights the cell of the hovered row from its lab and date.
		if (Number.isInteger(model.date)) {
			row.dataset.date = String(model.date);
		}

		row.classList.toggle("filtered", HIDDEN_LABS.has(lab.slug) || !keep(row));

		if (!row.classList.contains("filtered")) {
			rows.classList.remove("filtered");
			rows.previousElementSibling.classList.remove("filtered");
		}
		row.append(labIcon(lab.slug), element("span", "model", model.label), element("span", "dots"), element("span", "lab", lab.label), element("span", "day", when));
		appendRow(rows, row);
	};

	entries.slice(0, FIRST_ROWS).forEach(add);

	return (async () => {

		for (let start = FIRST_ROWS; start < entries.length; start += ROWS_PER_FRAME) {
			await new Promise((resolve) => requestAnimationFrame(resolve));
			entries.slice(start, start + ROWS_PER_FRAME).forEach(add);
		}
	})();
}

// Slugs of the hidden labs, read once when the page opens.
const HIDDEN_LABS = loadHidden(HIDDEN_KEY);

/**
 * Show only the rows of the labs that are not hidden and that pass the filter picked on the release chart, drop the months left empty, and show the empty state when no row is left.
 *
 * @param {HTMLElement} container Element that holds the model rows.
 * @param {function(HTMLElement): boolean} [keep] Filter of the release chart; every row passes when it is left out.
 * @returns {void}
 */
function applyLabFilter(container, keep) {
	requireInstance("container", container, HTMLElement);

	let quiet = container.querySelector(".empty.no-labs");

	if (!quiet) {
		quiet = emptyState();
		quiet.classList.add("no-labs");
		quiet.hidden = true;
		container.append(quiet);
	}

	filterMonths(container, HIDDEN_LABS, quiet, keep);
}

/**
 * Return the chips of the Labs layer: one per lab, with its icon and home page.
 *
 * @param {?object} index Parsed `index.json`, or null when it could not be read.
 * @returns {?Array<{key: string, label: string, icon: Node, url: ?string}>} One entry per lab, or null without an index.
 */
function labEntries(index) {
	if (index !== null && typeof index !== "object") {
		throw new TypeError("index must be an object or null");
	}

	if (!index || !Array.isArray(index.labs)) {
		return null;
	}

	return index.labs.map((lab) => ({key: lab.slug, label: lab.label, icon: labIcon(lab.slug), url: typeof lab.home === "string" ? lab.home : null}));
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

	// Both classes hide the names; they come off before measuring, and the page is not drawn in between.
	container.classList.remove("icons-only", "fitting");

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
		const entries = await loadModels(index);
		const chart = buildReleaseChart(entries, () => applyLabFilter(container, chart.keep));
		const rest = renderModels(container, entries, chart?.keep);

		renderFilterChips(labEntries(index), "labs", HIDDEN_LABS, HIDDEN_KEY, () => {
			applyLabFilter(container, chart?.keep);
			chart?.refresh();
		});

		// The first lines are in: they start their entrance and the loading blob goes; the lab names are fitted once every line is there.
		cascade(container);
		hideLoader();
		await rest;
		applyLabFilter(container, chart?.keep);
		watchLabNames(container);
	}

	hideLoader();
});
