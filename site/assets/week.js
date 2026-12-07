/**
 * This week page runtime for Tech Feed.
 *
 * Read the data files of the three sections and show the last seven days in
 * three columns: the HOT stories, every model released, and the conferences
 * whose tickets opened or sold out. Each column uses the rows of its own page,
 * leaves out what the visitor hid with Following there, and is left out when it
 * is empty. The HOT stories come from `news/site/hot.json` and the ticket
 * changes from `tickets.since`, both written by the Raspberry updater. Load
 * after `landing.js` and `section.js`.
 */

const WEEK_DAYS = 7;

// What the visitor hid with Following on each page: news sources by name, labs by slug, conferences by name.
const HIDDEN_NEWS = loadHidden("tech-feed:hidden-sources");
const HIDDEN_MODELS = loadHidden("tech-feed:hidden-labs");
const HIDDEN_EVENTS = loadHidden("tech-feed:hidden-conferences");

/**
 * Build a column: its heading, then a list that takes the rows.
 *
 * @param {string} title Heading text.
 * @param {string} className Classes of the list, after `months`.
 * @returns {{column: HTMLElement, rows: HTMLElement}} The column and the `.rows` element of its list.
 */
function weekColumn(title, className) {
	requireText("title", title);

	if (typeof className !== "string") {
		throw new TypeError("className must be a string");
	}

	const node = element("section", "week-column");
	const list = element("div", `months ${className}`.trim());
	const rows = element("div", "rows");

	list.append(rows);
	node.append(element("div", "month", title), list);

	return {column: node, rows};
}

/**
 * Load the data of the three sections and render the week.
 *
 * @returns {Promise<void>} Resolves when the page is filled.
 */
async function renderWeek() {
	const now = Math.floor(Date.now() / 1000);
	const since = now - WEEK_DAYS * DAY_SECONDS;

	const [hotFile, models, conferences, newsIcons] = await Promise.all([getJson("../news/site/hot.json"), getJson("../models/index.json"), getJson("../conferences/index.json"), getJson("../news/icons/index.json")]);
	const labFiles = models ? await Promise.all(models.labs.map((lab) => (lab.site ? getJson(`../models/${lab.site}`) : null))) : [];
	const confFiles = conferences ? await Promise.all(conferences.conferences.map((conference) => getJson(`../conferences/${conference.site}`))) : [];

	const hot = (hotFile?.items || []).filter((item) => item.date >= since && !HIDDEN_NEWS.has(item.source));
	const releases = labFiles.flatMap((file, position) => (HIDDEN_MODELS.has(models.labs[position].slug) ? [] : file?.models || []).filter((model) => Number.isInteger(model.date) && model.date >= since).map((model) => ({lab: models.labs[position], model}))).sort((a, b) => b.model.date - a.model.date);
	const tickets = confFiles.map((file, position) => ({file, site: conferences.conferences[position].site, edition: file?.edition})).filter(({file, edition}) => edition && !HIDDEN_EVENTS.has(file.label) && edition.end >= now && TICKET_TAGS[edition.tickets?.status] && edition.tickets.since >= since).sort((a, b) => a.edition.start - b.edition.start);

	document.querySelector(".span-of-week").textContent = `${formatDays(since, since)} to ${formatDays(now, now)}`;

	const page = document.querySelector(".week");
	const columns = [];

	// HOT: the rows of the News list, with the source after the dots.
	if (hot.length) {
		const {column, rows} = weekColumn("Hot", "");

		for (const item of hot) {
			const row = rowElement(item.url);
			const file = newsIcons?.icons?.[item.source];

			row.title = item.title;
			row.append(faviconIcon(file ? `../news/${file}` : null), element("span", "model", item.title), element("span", "dots"), element("span", "lab", item.source), element("span", "day", formatDays(item.date, item.date)));
			appendRow(rows, row);
		}

		columns.push(column);
	}

	// Models: the rows of the Models page.
	if (releases.length) {
		const {column, rows} = weekColumn("Models", "");

		for (const {lab, model} of releases) {
			const row = rowElement(model.url);

			row.title = model.label;
			row.append(labIcon(lab.slug), element("span", "model", model.label), element("span", "dots"), element("span", "lab", lab.label), element("span", "day", formatDays(model.date, model.date)));
			appendRow(rows, row);
		}

		columns.push(column);
	}

	// Tickets: the rows of the Conferences page, the tag after the days.
	if (tickets.length) {
		const {column, rows} = weekColumn("Tickets", "events");

		for (const {file, site, edition} of tickets) {
			const row = rowElement(edition.url);
			const lead = element("span", "lead");
			const status = edition.tickets.status;
			const icon = typeof file.icon === "string" ? `../conferences/${site.replace(/[^/]*$/, file.icon)}` : null;

			lead.append(faviconIcon(icon), element("span", "model", file.label), element("span", "dots"), element("span", "lab", edition.place || ""));
			row.classList.add("event");
			row.title = file.label;
			row.append(lead, element("span", "day", formatDays(edition.start, edition.end)), element("span", `tag tag-${status}`, TICKET_TAGS[status]));
			appendRow(rows, row);
		}

		columns.push(column);
	}

	page.append(...columns);

	// Nothing in any column: the page keeps its own empty state, in the words of the other pages.
	if (!columns.length) {
		const quiet = element("div", "empty");

		quiet.append(element("span", "empty-label", "All caught up"), element("p", "empty-text", "Go touch some grass."));
		page.replaceWith(quiet);
	}

	hideLoader();
}

document.addEventListener("DOMContentLoaded", renderWeek);
