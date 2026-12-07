/**
 * Conferences page runtime for Tech Feed.
 *
 * Read `index.json` next to the page, then the `site/latest.json` file of every
 * conference (written by the Raspberry updater), keep the editions that have not
 * ended, and list them as dotted-leader lines grouped by the month they start,
 * soonest first. When there is nothing to list, show the message already in the
 * page. The "Following N conferences" button opens a layer (from `section.js`)
 * that lists every conference the feed checks, so a missing edition can be told
 * apart from a missing conference; its chips choose which conferences the list
 * shows, and the choice is kept in the browser. Load after `landing.js` and
 * `section.js`.
 */

// Browser storage key of the conferences the visitor hid; hidden ones are saved, so a conference added later shows by default.
const HIDDEN_KEY = "tech-feed:hidden-conferences";

// Names of the hidden conferences, read once when the page opens.
const HIDDEN_CONFERENCES = loadHidden(HIDDEN_KEY);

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
 * Load the upcoming editions of every conference that has a site file.
 *
 * @param {?object} index Parsed `index.json`, or null when it could not be read.
 * @returns {Promise<Array<{label: string, icon: ?string, edition: {start: number, end: number, place: ?string, url: ?string, tickets: {status: string, url: ?string}}}>>} One entry per edition that has not ended, soonest first.
 */
async function loadConferences(index) {
	if (index !== null && typeof index !== "object") {
		throw new TypeError("index must be an object or null");
	}

	if (!index || !Array.isArray(index.conferences)) {
		return [];
	}

	const files = await Promise.all(index.conferences.map((conference) => getJson(conference.site)));
	const today = Math.floor(Date.now() / 1000 / DAY_SECONDS) * DAY_SECONDS;

	// The icon file sits next to the site file of its conference.
	const iconOf = (file, position) => (typeof file.icon === "string" ? index.conferences[position].site.replace(/[^/]*$/, file.icon) : null);

	return files
		.map((file, position) => (file && file.edition && Number.isInteger(file.edition.end) && file.edition.end >= today ? {label: file.label, icon: iconOf(file, position), edition: file.edition} : null))
		.filter(Boolean)
		.sort((a, b) => a.edition.start - b.edition.start);
}

/**
 * Render the conference lines, grouped by starting month, into a container.
 *
 * @param {HTMLElement} container Element that receives the month groups.
 * @param {Array<{label: string, edition: object}>} entries Editions from `loadConferences`.
 * @returns {void}
 */
function renderConferences(container, entries) {
	requireInstance("container", container, HTMLElement);

	if (!Array.isArray(entries)) {
		throw new TypeError("entries must be an array");
	}

	if (!entries.length) {
		container.querySelector(".empty").hidden = false;
		return;
	}

	let rows = null;
	let current = "";

	for (const {label, icon, edition} of entries) {
		const month = monthOf(edition.start);

		if (month !== current) {
			current = month;
			rows = element("div", "rows");
			container.append(element("div", "month", month), rows);
		}

		const row = rowElement(edition.url);
		const status = edition.tickets ? edition.tickets.status : "unknown";

		const lead = element("span", "lead");

		lead.append(faviconIcon(icon), element("span", "model", label), element("span", "dots"), element("span", "lab", edition.place || ""));
		row.classList.add("event");
		row.dataset.key = label;
		row.append(lead, element("span", "day", formatDays(edition.start, edition.end)));

		if (TICKET_TAGS[status]) {
			row.append(element("span", `tag tag-${status}`, TICKET_TAGS[status]));
		}

		appendRow(rows, row);
	}
}

document.addEventListener("DOMContentLoaded", async () => {
	const container = document.querySelector(".months");
	const index = await getJson("index.json");
	const others = index && Array.isArray(index.untracked) ? index.untracked : [];
	const entries = await loadConferences(index);

	// Only conferences with an upcoming edition have an icon; the chips of the others show the name alone.
	const icons = new Map(entries.filter((entry) => entry.icon).map((entry) => [entry.label, entry.icon]));
	const chip = (locked) => ({label, home}) => ({key: label, label, locked, icon: !locked && icons.has(label) ? faviconIcon(icons.get(label)) : null, url: typeof home === "string" ? home : null});

	// Conferences left out on purpose (suspended, or a site that cannot be read) stay off and cannot be turned on.
	const followed = index && Array.isArray(index.conferences) ? index.conferences.map(chip(false)).concat(others.map(chip(true))) : null;

	bindFollowing();

	if (container) {
		renderConferences(container, entries);
		cascade(container);
	}

	const quiet = container ? container.querySelector(".empty") : null;

	renderFilterChips(followed, "conferences", HIDDEN_CONFERENCES, HIDDEN_KEY, () => container && quiet && filterMonths(container, HIDDEN_CONFERENCES, quiet));
	hideLoader();
});
