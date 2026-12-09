/**
 * News page runtime for Tech Feed.
 *
 * Read `index.json` next to the page for the update time and the list of
 * sources, then `site/latest.json` (written by the Raspberry updater after the
 * Codex filters) for the items of the last 24 hours, and show each item as a
 * card: a generated cover from `covers.js`, the title, the time in the
 * visitor's time zone after a Hot and a New tag where they apply, and the source with its icon
 * (`icons/index.json`). A click flips the card to its back, with the intro of
 * the article and the link to it. The All / Hot / New
 * filter above the cards shows only the HOT items or only the new ones, and the chips of the
 * Sources layer choose which sources the page shows; the choice is kept in the
 * browser. Load after
 * `landing.js`, `section.js`, `cover-styles.js` and `covers.js`.
 */

// Icon file of each source, by source name, from `icons/index.json` (written by the Raspberry updater).
const SOURCE_ICONS = new Map();

// Browser storage key of the sources the visitor hid; hidden ones are saved, so a source added later shows by default.
const HIDDEN_KEY = "tech-feed:hidden-sources";

// Names of the hidden sources, read once when the page opens.
const HIDDEN_SOURCES = loadHidden(HIDDEN_KEY);

// Browser storage key of the links of the news the visitor looked at, each with the time it was last on the page in view.
const SEEN_KEY = "tech-feed:seen-news";

// How long a link stays seen after it was last on the page in view, in seconds; longer than any news stays on the page.
const SEEN_KEEP_SECONDS = 7 * 86400;

// How long the page must stay in view and focused before its news count as seen, in milliseconds.
const SEEN_AFTER_MS = 2000;

/**
 * Return the links the visitor looked at in this browser, with the time each was last on the page in view.
 *
 * @returns {?Map<string, number>} Unix time in seconds by link; null when nothing is saved yet or storage is blocked.
 */
function loadSeen() {
	try {
		const saved = JSON.parse(localStorage.getItem(SEEN_KEY));
		const now = Math.floor(Date.now() / 1000);

		// Earlier versions of the page saved only the links.
		if (Array.isArray(saved)) {
			return new Map(saved.filter((link) => typeof link === "string").map((link) => [link, now]));
		}

		if (saved && typeof saved === "object") {
			return new Map(Object.entries(saved).filter(([, time]) => Number.isInteger(time)));
		}
	} catch {
		// Blocked storage or a damaged value counts as nothing saved.
	}

	return null;
}

/**
 * Add links to the seen ones in this browser and drop the links not on the page in view for SEEN_KEEP_SECONDS.
 *
 * The links seen before are kept, so a news that leaves the list for a while
 * and comes back, or a page that loads an older list, does not make it new
 * again.
 *
 * @param {Array<string>} links Links of the news on the page.
 * @returns {void}
 */
function saveSeen(links) {
	if (!Array.isArray(links)) {
		throw new TypeError("links must be an array");
	}

	const now = Math.floor(Date.now() / 1000);
	const seen = loadSeen() || new Map();

	links.forEach((link) => seen.set(link, now));

	const kept = Object.fromEntries([...seen].filter(([, time]) => time >= now - SEEN_KEEP_SECONDS));

	try {
		localStorage.setItem(SEEN_KEY, JSON.stringify(kept));
	} catch {
		// Storage can be blocked (private mode); nothing is new then.
	}
}

/**
 * Return the links of the items the visitor has not looked at before.
 *
 * On the first visit nothing is new, and the links are saved at once. When
 * storage is blocked nothing is new.
 *
 * @param {Array<object>} items Items from `loadNews`.
 * @returns {Set<string>} Links of the new items.
 */
function newLinks(items) {
	if (!Array.isArray(items)) {
		throw new TypeError("items must be an array");
	}

	const links = items.map((item) => item.url);
	const seen = loadSeen();

	if (seen === null) {
		saveSeen(links);
		return new Set();
	}

	return new Set(links.filter((link) => !seen.has(link)));
}

/**
 * Save the links of the items as seen once the page has stayed in view and focused for SEEN_AFTER_MS.
 *
 * A page that refreshes in a background tab or behind another window saves
 * nothing, so its new items stay new until the visitor looks at them.
 *
 * @param {Array<object>} items Items from `loadNews`.
 * @returns {void}
 */
function saveSeenWhenViewed(items) {
	if (!Array.isArray(items)) {
		throw new TypeError("items must be an array");
	}

	// An empty list means the news could not be read; keeping the old links avoids showing every news as new next time.
	if (!items.length) {
		return;
	}

	const viewed = () => document.visibilityState === "visible" && document.hasFocus();
	const events = ["visibilitychange", "focus", "blur"];
	let timer = 0;

	const save = () => {

		if (!viewed()) {
			return;
		}

		saveSeen(items.map((item) => item.url));
		events.forEach((name) => window.removeEventListener(name, update));
	};

	// The count starts again each time the page comes into view.
	const update = () => {
		clearTimeout(timer);

		if (viewed()) {
			timer = setTimeout(save, SEEN_AFTER_MS);
		}
	};

	events.forEach((name) => window.addEventListener(name, update));
	update();
}

/**
 * Return the date and time of a Unix timestamp in the visitor's time zone, such as "Nov 26, 09:50".
 *
 * @param {number} seconds Unix timestamp in seconds.
 * @returns {string} Short month, day and 24-hour time.
 */
function formatMoment(seconds) {
	if (!Number.isInteger(seconds)) {
		throw new TypeError("seconds must be an integer");
	}

	const when = new Date(seconds * 1000);
	const day = when.toLocaleDateString("en-US", {month: "short", day: "numeric"});
	const time = when.toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"});

	return `${day}, ${time}`;
}

/**
 * Load the items of the site file named by the index.
 *
 * @param {?object} index Parsed `index.json`, or null when it could not be read.
 * @returns {Promise<Array<{id: string, title: string, source: string, url: string, date: number, hot: boolean, summary: ?string}>>} Valid items, newest first.
 */
async function loadNews(index) {
	if (index !== null && typeof index !== "object") {
		throw new TypeError("index must be an object or null");
	}

	const file = await getJson(index && typeof index.site === "string" ? index.site : "site/latest.json");

	if (!file || !Array.isArray(file.items)) {
		return [];
	}

	return file.items
		.filter((item) => item && typeof item.title === "string" && typeof item.url === "string" && Number.isInteger(item.date))
		.sort((a, b) => b.date - a.date);
}

/**
 * Return the intro of an item when it says something, or null; feeds such as Hacker News only give "Comments".
 *
 * Feeds often cut their summary in the middle of a sentence; such a summary gets an ellipsis at the end.
 *
 * @param {*} summary Intro text from the site file.
 * @returns {?string} Trimmed intro of at least 40 characters, ending with an ellipsis when it was cut, or null.
 */
function usableIntro(summary) {
	const text = typeof summary === "string" ? summary.trim() : "";

	if (text.length < 40) {
		return null;
	}

	return /[.!?…"'”’)\]]$/.test(text) ? text : `${text}…`;
}

/**
 * Build the card of one item: the front shows the cover, the title, the time and the source; the back shows the intro over the darkened cover and the link to the article.
 *
 * @param {{title: string, source: string, url: string, date: number, hot: boolean, summary: ?string}} item News item.
 * @param {number} position Position of the card, used for the entrance delay.
 * @returns {HTMLElement} Card that flips when clicked.
 */
function newsCard(item, position) {
	if (!item || typeof item.url !== "string") {
		throw new TypeError("item must have a url");
	}

	if (!Number.isInteger(position) || position < 0) {
		throw new RangeError("position must be a non-negative integer");
	}

	const hot = item.hot ? " is-hot" : "";
	const fresh = item.fresh ? " is-new" : "";
	const card = element("div", `flip-card${hot}${fresh}`);
	const inner = element("div", "inner");
	const front = element("div", "face front card");
	const back = element("div", "face back");
	const art = element("div", "art");
	const image = element("img", "");
	const foot = element("div", "foot");
	const source = element("span", "source", item.source || "");
	const read = element("a", "read", "Read full article");
	const intro = usableIntro(item.summary);

	card.tabIndex = 0;
	card.setAttribute("role", "button");
	card.setAttribute("aria-pressed", "false");
	card.style.setProperty("--j", position);
	card.dataset.key = item.source || "";
	image.alt = "";
	image.draggable = false;
	source.title = item.source || "";
	read.href = item.url;
	read.target = "_blank";
	read.rel = "noopener";

	image.addEventListener("load", () => image.classList.add("ready"), {once: true});
	coverUrl(item.url).then((url) => {
		image.src = url;
		// Both faces draw the blurred cover from this property.
		card.style.setProperty("--cover", `url(${url})`);
	}).catch((error) => console.warn("Cover not drawn:", error));

	art.append(image);
	const from = element("span", "from");

	// The icon of the source sits before its name on the front only; the back does not repeat the source.
	if (SOURCE_ICONS.has(item.source)) {
		from.append(faviconIcon(SOURCE_ICONS.get(item.source)));
	}

	from.append(source);
	const when = element("span", "when");

	// The tags of a HOT or new item come before the time, Hot first.
	if (item.hot) {
		when.append(element("span", "flag hot", "Hot"));
	}

	if (item.fresh) {
		when.append(element("span", "flag new", "New"));
	}

	when.append(formatMoment(item.date));
	foot.append(when, from);
	front.append(art, element("h3", "", item.title), foot);
	back.append(element("h3", "", item.title), element("p", "intro", intro || ""), read);
	inner.append(front, back);
	card.append(inner);

	return card;
}

/**
 * Flip a card to its back or its front.
 *
 * @param {HTMLElement} card A `.flip-card`.
 * @param {boolean} flipped Whether the back is shown.
 * @returns {void}
 */
function setFlipped(card, flipped) {
	requireInstance("card", card, HTMLElement);

	if (typeof flipped !== "boolean") {
		throw new TypeError("flipped must be a boolean");
	}

	card.classList.toggle("flipped", flipped);
	card.setAttribute("aria-pressed", String(flipped));

	if (flipped) {
		fitIntro(card);
	}
}

/**
 * Clamp the intro on the back of a card to the whole lines that fit above the link, so the last visible line ends with an ellipsis.
 *
 * @param {HTMLElement} card A `.flip-card`.
 * @returns {void}
 */
function fitIntro(card) {
	requireInstance("card", card, HTMLElement);

	const intro = card.querySelector(".back .intro");

	if (!intro) {
		return;
	}

	// The intro is stretched to the free height; without a max height Chrome still paints the lines past the clamp.
	intro.style.maxHeight = "";

	const lineHeight = parseFloat(getComputedStyle(intro).lineHeight);
	const lines = Math.max(0, Math.floor(intro.clientHeight / lineHeight));

	intro.style.webkitLineClamp = String(lines);
	intro.style.maxHeight = `${lines * lineHeight}px`;
}

/**
 * Attach the flip listeners: a click or Enter flips a card and turns the others back, Escape or a click outside the cards turns every card back; the link on the back opens the article.
 *
 * @param {HTMLElement} grid Element that holds the cards.
 * @returns {void}
 */
function bindFlips(grid) {
	requireInstance("grid", grid, HTMLElement);

	grid.addEventListener("click", (event) => {
		const card = event.target.closest(".flip-card");

		if (!card || event.target.closest(".read")) {
			return;
		}

		const selection = window.getSelection();

		// A drag that selected text in the card is a selection, not a click.
		if (selection && !selection.isCollapsed && card.contains(selection.anchorNode)) {
			return;
		}

		const flip = !card.classList.contains("flipped");

		grid.querySelectorAll(".flip-card.flipped").forEach((other) => other !== card && setFlipped(other, false));
		setFlipped(card, flip);
	});

	grid.addEventListener("keydown", (event) => {
		const card = event.target.closest(".flip-card");

		if (card && !event.target.closest(".read") && (event.key === "Enter" || event.key === " ")) {
			event.preventDefault();
			card.click();
		}
	});

	document.addEventListener("keydown", (event) => {

		if (event.key === "Escape") {
			grid.querySelectorAll(".flip-card.flipped").forEach((card) => setFlipped(card, false));
		}
	});

	// A narrower or wider card wraps the intro differently, so the clamp of a flipped card is measured again.
	window.addEventListener("resize", () => grid.querySelectorAll(".flip-card.flipped").forEach(fitIntro));

	// A click anywhere outside the cards turns every card back.
	document.addEventListener("click", (event) => {

		if (!event.target.closest(".flip-card")) {
			grid.querySelectorAll(".flip-card.flipped").forEach((card) => setFlipped(card, false));
		}
	});
}

/**
 * Show the cards, or the empty message when there is nothing to show.
 *
 * @param {HTMLElement} grid Element that receives the cards.
 * @param {Array<object>} items Items from `loadNews`.
 * @returns {void}
 */
function renderNews(grid, items) {
	requireInstance("grid", grid, HTMLElement);

	if (!Array.isArray(items)) {
		throw new TypeError("items must be an array");
	}

	if (!items.length) {
		document.querySelector(".empty").hidden = false;
		return;
	}

	items.forEach((item, position) => grid.append(newsCard(item, position)));
	grid.classList.add("cascade");
	bindFlips(grid);
}

/**
 * Return the chips of the Sources layer: one per publisher.
 *
 * @param {?object} index Parsed `index.json`, or null when it could not be read.
 * @returns {?Array<{key: string, label: string, icon: ?Node, url: ?string}>} One entry per publisher, with its icon when there is one and its home page, or null without an index.
 */
function sourceEntries(index) {
	if (index !== null && typeof index !== "object") {
		throw new TypeError("index must be an object or null");
	}

	if (!index || !Array.isArray(index.sources)) {
		return null;
	}

	// One chip per publisher; a publisher with several feeds links to the home page of its first one.
	const homes = new Map();

	index.sources.forEach((source) => typeof source.label === "string" && !homes.has(source.label) && homes.set(source.label, typeof source.home === "string" && source.home ? source.home : null));

	return [...homes].map(([label, url]) => ({key: label, label, icon: SOURCE_ICONS.has(label) ? faviconIcon(SOURCE_ICONS.get(label)) : null, url}));
}

/**
 * Hide the cards of the hidden sources, and show the empty state when there are cards but none is left in view, the All / Hot / New filter included.
 *
 * @param {HTMLElement} grid Element that holds the cards.
 * @returns {void}
 */
function applySourceFilter(grid) {
	requireInstance("grid", grid, HTMLElement);

	const cards = [...grid.querySelectorAll(".flip-card")];
	const quiet = document.querySelector(".empty");

	for (const card of cards) {
		card.classList.toggle("filtered", HIDDEN_SOURCES.has(card.dataset.key));
	}

	// With no cards at all the page keeps its own empty state.
	if (cards.length && quiet) {
		quiet.hidden = cards.some((card) => getComputedStyle(card).display !== "none");
	}
}

/**
 * Reserve the place of the All / Hot / New filter when some item is HOT or new and attach its listeners; it stays invisible until `revealFilter`.
 *
 * Hot and New are left out when no item is HOT or new.
 *
 * @param {Array<object>} items Items from `loadNews`, new ones marked `fresh`.
 * @returns {?HTMLElement} The filter, or null when no item is HOT or new.
 */
function bindNewsFilter(items) {
	if (!Array.isArray(items)) {
		throw new TypeError("items must be an array");
	}

	const filter = document.querySelector(".news-filter");

	if (!filter) {
		return null;
	}

	const present = {hot: items.some((item) => item.hot), new: items.some((item) => item.fresh)};

	filter.querySelectorAll("button[data-filter]").forEach((button) => button.dataset.filter in present && !present[button.dataset.filter] && button.remove());

	if (!present.hot && !present.new) {
		return null;
	}

	filter.hidden = false;
	filter.prepend(element("span", "thumb"));

	const active = () => filter.querySelector('button[aria-pressed="true"]');

	placeThumb(filter, active(), false);
	document.fonts.ready.then(() => placeThumb(filter, active(), false));

	filter.addEventListener("click", (event) => {
		const button = event.target.closest("button[data-filter]");

		// The filter is off while a card is flipped.
		if (!button || button === active() || document.querySelector(".flip-card.flipped")) {
			return;
		}

		document.body.dataset.show = button.dataset.filter;
		filter.querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
		placeThumb(filter, button, true);
		applySourceFilter(document.querySelector(".cards"));
		replayEntrance(document.querySelector(".cards"));
	});

	return filter;
}

/**
 * Play the card entrance again on the cards left visible, numbered from the first one, after the filter changes.
 *
 * @param {HTMLElement} grid Element that holds the cards.
 * @returns {void}
 */
function replayEntrance(grid) {
	requireInstance("grid", grid, HTMLElement);

	const visible = [...grid.querySelectorAll(".flip-card")].filter((card) => getComputedStyle(card).display !== "none");

	visible.forEach((card, position) => card.style.setProperty("--j", position));
	grid.classList.remove("cascade");
	void grid.offsetWidth;
	grid.classList.add("cascade");
}

/**
 * Fade the filter in together with the first card, when its entrance starts.
 *
 * @param {HTMLElement} filter The `.news-filter` element.
 * @param {HTMLElement} grid Element that holds the cards.
 * @returns {Promise<void>} Resolves when the filter is shown.
 */
async function revealFilter(filter, grid) {
	requireInstance("filter", filter, HTMLElement);
	requireInstance("grid", grid, HTMLElement);

	const first = grid.querySelector(".card");

	if (first) {
		await Promise.all(first.getAnimations().map((animation) => animation.ready.catch(() => {})));
	}

	filter.classList.add("shown");
}

document.addEventListener("DOMContentLoaded", async () => {
	const grid = document.querySelector(".cards");
	const [index, icons] = await Promise.all([getJson("index.json"), getJson("icons/index.json")]);

	if (icons && icons.icons && typeof icons.icons === "object") {
		Object.entries(icons.icons).forEach(([label, path]) => typeof path === "string" && SOURCE_ICONS.set(label, path));
	}

	bindFollowing();

	if (grid) {
		const listed = await loadNews(index);
		const fresh = newLinks(listed);
		const items = listed.map((item) => (fresh.has(item.url) ? {...item, fresh: true} : item));

		saveSeenWhenViewed(listed);

		const filter = bindNewsFilter(items);

		renderNews(grid, items);

		// The chips apply the saved choice at once; the entrance then numbers only the cards left in view.
		renderFilterChips(sourceEntries(index), "sources", HIDDEN_SOURCES, HIDDEN_KEY, () => applySourceFilter(grid));
		replayEntrance(grid);

		if (filter) {
			revealFilter(filter, grid);
		}
	}

	hideLoader();
});
