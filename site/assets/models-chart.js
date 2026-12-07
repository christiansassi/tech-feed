/**
 * Release chart of the Models page.
 *
 * A section between the header and the list, closed by default, that the
 * visitor opens and closes from its heading; the browser remembers the choice
 * and the range. Inside: a matrix of every followed lab over a range (1M, 3M,
 * 1Y, All), most active first, that scrolls past eight rows; the number of models
 * they released and a line of their releases together, on the same columns as
 * the matrix. Hovering a row of the list lights its cell. models.js builds it
 * once the models are loaded and refreshes it when the followed labs change.
 */

const CHART_KEY = "tech-feed:release-chart";
const RANGE_KEY = "tech-feed:release-range";
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RANGES = [{id: "1m", label: "1M"}, {id: "3m", label: "3M"}, {id: "1y", label: "1Y"}, {id: "all", label: "All"}];

// Length of the entrance in seconds, the same for the line and the matrix, and of the fade of one cell.
const ENTER_SECONDS = 1.1;
const CELL_SECONDS = 0.35;
const easeOut = (k) => 1 - Math.pow(1 - k, 3);

/**
 * Return the periods of a range, oldest first, each with its bounds in Unix seconds and its labels.
 *
 * @param {string} range One of the ids in RANGES.
 * @param {number} firstYear Year of the oldest dated model, where the "all" range starts.
 * @returns {Array<{start: number, end: number, short: string, long: string}>} Periods of the range.
 */
function rangePeriods(range, firstYear) {
	if (!RANGES.some((entry) => entry.id === range)) {
		throw new RangeError("range must be one of the ids in RANGES");
	}

	if (!Number.isInteger(firstYear)) {
		throw new TypeError("firstYear must be an integer");
	}

	const now = new Date();
	const seconds = (date) => Math.floor(date.getTime() / 1000);
	const day = (date) => `${MONTH_NAMES[date.getMonth()]} ${date.getDate()}`;
	const list = [];

	if (range === "1m") {

		for (let back = 29; back >= 0; back--) {
			const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);

			list.push({start: seconds(first), end: seconds(new Date(first.getFullYear(), first.getMonth(), first.getDate() + 1)), short: day(first), long: `${day(first)}, ${first.getFullYear()}`});
		}
	}

	if (range === "3m") {
		const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));

		for (let back = 12; back >= 0; back--) {
			const first = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - back * 7);

			list.push({start: seconds(first), end: seconds(new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7)), short: day(first), long: `Week of ${day(first)}`});
		}
	}

	if (range === "1y") {

		for (let back = 11; back >= 0; back--) {
			const first = new Date(now.getFullYear(), now.getMonth() - back, 1);

			list.push({start: seconds(first), end: seconds(new Date(first.getFullYear(), first.getMonth() + 1, 1)), short: MONTH_NAMES[first.getMonth()], long: `${MONTH_NAMES[first.getMonth()]} ${first.getFullYear()}`});
		}
	}

	if (range === "all") {

		for (let year = firstYear; year <= now.getFullYear(); year++) {
			list.push({start: seconds(new Date(year, 0, 1)), end: seconds(new Date(year + 1, 0, 1)), short: String(year), long: String(year)});
		}
	}

	return list;
}

/**
 * Count the models of each period, in total and by lab slug.
 *
 * @param {Array<{lab: object, model: object}>} entries Dated models from `loadModels`.
 * @param {Array<{start: number, end: number}>} periods Periods from `rangePeriods`, oldest first.
 * @returns {Array<{total: number, labs: Map<string, number>}>} One count per period.
 */
function countReleases(entries, periods) {
	if (!Array.isArray(entries) || !Array.isArray(periods)) {
		throw new TypeError("entries and periods must be arrays");
	}

	const counts = periods.map(() => ({total: 0, labs: new Map()}));

	for (const {lab, model} of entries) {
		const position = periods.findIndex((period) => model.date >= period.start && model.date < period.end);

		if (position < 0) {
			continue;
		}

		counts[position].total += 1;
		counts[position].labs.set(lab.slug, (counts[position].labs.get(lab.slug) || 0) + 1);
	}

	return counts;
}

/**
 * Return the lab slugs of a set of counts with their totals, most models first.
 *
 * @param {Array<{labs: Map<string, number>}>} counts Counts from `countReleases`.
 * @returns {Array<[string, number]>} Lab slugs with their number of models.
 */
function rankLabs(counts) {
	if (!Array.isArray(counts)) {
		throw new TypeError("counts must be an array");
	}

	const totals = new Map();

	for (const count of counts) {

		for (const [slug, value] of count.labs) {
			totals.set(slug, (totals.get(slug) || 0) + value);
		}
	}

	return [...totals].sort((a, b) => b[1] - a[1]);
}

/**
 * Animate the number shown in a node from its current value to a new one.
 *
 * @param {HTMLElement} node Element whose text is the number.
 * @param {number} to Value to reach.
 * @returns {void}
 */
function countTo(node, to) {
	requireInstance("node", node, HTMLElement);

	if (!Number.isFinite(to)) {
		throw new RangeError("to must be a finite number");
	}

	const from = Number(node.dataset.value || 0);
	const start = performance.now();
	const run = String(Number(node.dataset.run || 0) + 1);

	node.dataset.run = run;
	node.dataset.value = String(to);

	const step = (time) => {

		// A newer count replaces this one.
		if (node.dataset.run !== run) {
			return;
		}

		const k = Math.min(1, (time - start) / 600);

		node.textContent = String(Math.round(from + (to - from) * easeOut(k)));

		if (k < 1) {
			requestAnimationFrame(step);
		}
	};

	requestAnimationFrame(step);
}

/**
 * Return an SVG path through points with the monotone cubic curve of Fritsch and Carlson, so the line never overshoots between two values.
 *
 * @param {Array<[number, number]>} points Points ordered by x.
 * @returns {string} Path data.
 */
function smoothPath(points) {
	if (!Array.isArray(points) || !points.length) {
		throw new TypeError("points must be a non-empty array");
	}

	const n = points.length;
	let path = `M${points[0][0]},${points[0][1]}`;

	if (n === 1) {
		return path;
	}

	const slopes = points.slice(1).map((point, i) => (point[1] - points[i][1]) / (point[0] - points[i][0]));

	const tangents = points.map((_, i) => {

		if (i === 0 || i === n - 1) {
			return slopes[Math.min(i, n - 2)];
		}

		return slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2;
	});

	for (let i = 0; i < n - 1; i++) {
		const [x0, y0] = points[i];
		const [x1, y1] = points[i + 1];
		const third = (x1 - x0) / 3;

		path += `C${x0 + third},${y0 + tangents[i] * third} ${x1 - third},${y1 - tangents[i + 1] * third} ${x1},${y1}`;
	}

	return path;
}

/**
 * Build the release chart, insert it under the page header and keep it in step with the toggle, the range and the pointer.
 *
 * @param {Array<{lab: {slug: string, label: string}, model: object}>} entries Models from `loadModels`.
 * @returns {?{refresh: function(): void}} Handle that draws the chart again after the followed labs change, or null when no model has a date.
 */
function buildReleaseChart(entries) {
	if (!Array.isArray(entries)) {
		throw new TypeError("entries must be an array");
	}

	const dated = entries.filter((entry) => Number.isInteger(entry.model.date));

	if (!dated.length) {
		return null;
	}

	const firstYear = new Date(Math.min(...dated.map((entry) => entry.model.date)) * 1000).getFullYear();
	const labels = new Map(dated.map((entry) => [entry.lab.slug, entry.lab.label]));

	const section = element("section", "release-chart");
	const heading = element("div", "heading");
	const toggle = element("button", "toggle", "Show");
	const body = element("div", "body");
	const top = element("div", "top");
	const headline = element("div", "headline");
	const count = element("span", "count", "0");
	const ranges = element("div", "ranges segmented");
	const plot = element("div", "plot");

	toggle.type = "button";
	toggle.setAttribute("aria-expanded", "false");
	section.setAttribute("aria-label", "Model releases over time");
	ranges.setAttribute("role", "group");
	ranges.setAttribute("aria-label", "Range");

	headline.append(count, element("span", "unit", "models released"));
	ranges.append(element("span", "thumb"));
	top.append(headline, ranges);
	heading.append(element("span", "", "Releases"), element("span", "rule"), toggle);
	body.append(top, plot);
	section.append(heading, body);
	document.querySelector(".ledger > header").after(section);

	// The range of the last visit, or All.
	let range = RANGES.some((entry) => entry.id === localStorage.getItem(RANGE_KEY)) ? localStorage.getItem(RANGE_KEY) : "all";
	let periods = [];
	let counts = [];
	let moveTo = () => {};
	let matrix = null;
	let rowOf = new Map();
	let pointer = null;

	const rangeTotal = () => counts.reduce((sum, entry) => sum + entry.total, 0);

	// Set the number at once, stopping a running count.
	const setCount = (value) => {
		count.dataset.run = String(Number(count.dataset.run || 0) + 1);
		count.dataset.value = String(value);
		count.textContent = String(value);
	};

	const fillPlot = () => {
		const max = Math.max(1, ...counts.map((entry) => entry.total));
		const x = (position) => ((position + 0.5) / periods.length) * 1000;
		const y = (value) => 100 - (value / max) * 100;
		const ns = "http://www.w3.org/2000/svg";
		const line = element("div", "line");
		const draw = element("div", "draw");
		const svg = document.createElementNS(ns, "svg");
		const fill = document.createElementNS(ns, "path");
		const stroke = document.createElementNS(ns, "path");
		const band = element("span", "band");
		const dot = element("span", "dot");
		const points = counts.map((entry, position) => [x(position), y(entry.total)]);
		const curve = smoothPath(points);

		plot.style.setProperty("--n", String(periods.length));
		svg.setAttribute("viewBox", "0 0 1000 100");
		svg.setAttribute("preserveAspectRatio", "none");
		svg.innerHTML = '<defs><linearGradient id="release-fill" x1="0" y1="0" x2="0" y2="1"><stop class="area-top" offset="0"/><stop class="area-bottom" offset="1"/></linearGradient></defs>';
		fill.setAttribute("d", `${curve}L${points.at(-1)[0]},100L${points[0][0]},100Z`);
		fill.setAttribute("fill", "url(#release-fill)");
		stroke.setAttribute("d", curve);
		stroke.setAttribute("class", "stroke");
		stroke.setAttribute("vector-effect", "non-scaling-stroke");
		svg.append(fill, stroke);
		draw.append(svg);
		line.append(draw, dot);
		plot.replaceChildren(band, element("span", ""), line);

		// Every followed lab: most releases in the range at the top, then the labs without any, by name.
		const ranked = rankLabs(counts).map(([slug]) => slug);
		const idle = [...labels.keys()].filter((slug) => !HIDDEN_LABS.has(slug) && !ranked.includes(slug)).sort((a, b) => labels.get(a).localeCompare(labels.get(b)));
		const order = [...ranked, ...idle];
		const cellMax = Math.max(1, ...counts.flatMap((entry) => [...entry.labs.values()]));
		const columns = periods.map(() => []);
		const grid = [];
		const names = [];

		matrix = element("div", "matrix");
		rowOf = new Map(order.map((slug, row) => [slug, row]));

		order.forEach((slug, row) => {
			const name = element("span", "name");
			const cells = element("div", "cells");

			name.title = labels.get(slug);
			name.append(labIcon(slug), element("span", "text", labels.get(slug)));
			names.push(name);
			grid.push([]);

			counts.forEach((entry, column) => {
				const cell = element("span", "cell");
				const heat = element("span", "heat");
				const value = entry.labs.get(slug) || 0;

				heat.style.setProperty("--v", value ? String(0.25 + 0.75 * (value / cellMax)) : "0");
				// The line is uncovered with an ease-out cubic: each column starts when the edge of the line reaches it, so both end together.
				heat.style.setProperty("--delay", `${((ENTER_SECONDS - CELL_SECONDS) * (1 - Math.cbrt(1 - (column + 0.5) / periods.length))).toFixed(3)}s`);
				cell.dataset.value = String(value);
				cell.append(heat);
				cells.append(cell);
				columns[column].push(cell);
				grid[row].push(cell);
			});

			matrix.append(name, cells);
		});

		const axis = element("div", "axis");
		const tip = element("span", "tip");

		for (const position of new Set([0, Math.floor((periods.length - 1) / 2), periods.length - 1])) {
			const label = element("span", "", periods[position].short);

			label.style.setProperty("--i", String(position));
			axis.append(label);
		}

		axis.append(tip);
		plot.append(matrix, element("span", ""), axis);

		// Fade the edge of the matrix where more rows wait past it.
		const edges = () => {
			matrix.classList.toggle("more-above", matrix.scrollTop > 1);
			matrix.classList.toggle("more-below", matrix.scrollTop + matrix.clientHeight < matrix.scrollHeight - 1);
		};

		edges();

		matrix.addEventListener("scroll", () => {
			edges();

			// The rows move under a still pointer, so pick the cell under it again.
			if (pointer) {
				pick(pointer);
			}
		}, {passive: true});

		let lit = [];
		let column = null;
		let shown = null;
		let target = null;
		let frame = 0;
		let last = 0;

		const place = ([left, top]) => {
			band.style.transform = `translateX(${left - line.clientWidth / periods.length / 2}px)`;
			dot.style.transform = `translate(${left}px, ${top}px)`;
			tip.style.transform = `translateX(${left}px) translateX(-50%)`;
		};

		// Ease band, point and label toward the hovered period, one step per frame, so a fast pointer never leaves them halfway.
		const follow = (time) => {
			const step = last ? 1 - Math.exp(-(time - last) / 45) : 0.35;

			last = time;
			shown = shown.map((value, k) => value + (target[k] - value) * step);

			if (Math.abs(shown[0] - target[0]) < 0.3 && Math.abs(shown[1] - target[1]) < 0.3) {
				shown = target.slice();
				frame = 0;
				last = 0;
				place(shown);

				return;
			}

			frame = requestAnimationFrame(follow);
			place(shown);
		};

		// Light one period: the whole column from the line, or one cell when row is set.
		moveTo = (position, row) => {
			plot.classList.toggle("hovering", position !== null);
			plot.classList.toggle("single", position !== null && row !== null);
			lit.forEach((node) => node.classList.remove("on"));
			lit = [];

			if (position === null) {
				cancelAnimationFrame(frame);
				frame = 0;
				last = 0;
				shown = null;
				column = null;
				setCount(rangeTotal());

				return;
			}

			// The cells of the period (or the one cell), and the names of the labs that released something there.
			const cells = row === null ? columns[position] : [grid[row][position]];
			const released = cells.filter((cell) => cell.dataset.value !== "0").map((cell) => names[grid.findIndex((labCells) => labCells.includes(cell))]);

			lit = [...cells, ...released];
			lit.forEach((node) => node.classList.add("on"));
			tip.textContent = range === "3m" ? periods[position].short : periods[position].long;
			setCount(row === null ? counts[position].total : Number(grid[row][position].dataset.value));

			if (position === column) {
				return;
			}

			column = position;
			target = [((position + 0.5) / periods.length) * line.clientWidth, (y(counts[position].total) / 100) * line.clientHeight];

			// Coming from outside the plot: place everything at once instead of sliding from the last period.
			if (shown === null) {
				shown = target.slice();
				place(shown);
			} else if (!frame) {
				frame = requestAnimationFrame(follow);
			}
		};

		// One frame in the start state first, so the line and the cells animate; then drop the entrance delays.
		requestAnimationFrame(() => requestAnimationFrame(() => {
			draw.classList.add("shown");
			plot.classList.add("ready");
		}));

		setTimeout(() => plot.classList.add("settled"), ENTER_SECONDS * 1000 + 100);
	};

	const render = (fade) => {
		const followed = HIDDEN_LABS.size ? dated.filter((entry) => !HIDDEN_LABS.has(entry.lab.slug)) : dated;

		periods = rangePeriods(range, firstYear);
		counts = countReleases(followed, periods);
		plot.dataset.at = "null";
		countTo(count, rangeTotal());

		if (!fade) {
			fillPlot();

			return;
		}

		plot.classList.add("swapping");

		setTimeout(() => {
			plot.classList.remove("swapping", "ready", "settled", "hovering", "single");
			fillPlot();
		}, 180);
	};

	// The pointer picks the period under it; on a visible row of the matrix it also picks the lab, so one cell lights up. The gaps between rows belong to the nearest row, so moving down a column never flickers.
	const pick = (event) => {
		const line = plot.querySelector(".line");

		if (!line || plot.classList.contains("swapping")) {
			return;
		}

		const box = line.getBoundingClientRect();
		const view = matrix.getBoundingClientRect();
		const position = Math.floor(((event.clientX - box.left) / box.width) * periods.length);
		const at = position >= 0 && position < periods.length ? position : null;
		const inside = event.clientY >= view.top && event.clientY < view.bottom;
		const rows = [...matrix.querySelectorAll(".cells")].map((node) => node.getBoundingClientRect());
		const row = at === null || !inside ? -1 : rows.findIndex((rect) => event.clientY >= rect.top - 3 && event.clientY < rect.bottom + 3);
		const key = `${at}:${row}`;

		if (key !== plot.dataset.at) {
			plot.dataset.at = key;
			moveTo(at, row < 0 ? null : row);
		}
	};

	plot.addEventListener("pointermove", (event) => {
		pointer = event;
		pick(event);
	});

	plot.addEventListener("pointerleave", () => {
		pointer = null;
		plot.dataset.at = "null";
		moveTo(null, null);
	});

	// Bring a row of the matrix into view by scrolling the matrix only, never the page.
	const reveal = (row) => {
		const cells = matrix.querySelectorAll(".cells")[row];
		const top = cells.offsetTop;

		if (top >= matrix.scrollTop && top + cells.offsetHeight <= matrix.scrollTop + matrix.clientHeight) {
			return;
		}

		const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

		matrix.scrollTo({top: top - (matrix.clientHeight - cells.offsetHeight) / 2, behavior: still ? "auto" : "smooth"});
	};

	// A row of the list under the pointer or the focus lights its cell, as a hover on the cell would; the pointer on the plot comes first.
	const showRow = (row) => {

		if (!section.classList.contains("open") || !matrix || plot.classList.contains("swapping") || pointer) {
			return;
		}

		const lab = row ? rowOf.get(row.dataset.key) : undefined;
		const date = row ? Number(row.dataset.date) : NaN;
		const position = lab === undefined ? -1 : periods.findIndex((period) => date >= period.start && date < period.end);
		const key = position < 0 ? "null" : `${position}:${lab}`;

		if (key === plot.dataset.at) {
			return;
		}

		plot.dataset.at = key;

		if (position < 0) {
			moveTo(null, null);

			return;
		}

		moveTo(position, lab);
		reveal(lab);
	};

	const months = document.querySelector(".months");

	for (const type of ["pointerover", "focusin"]) {
		months.addEventListener(type, (event) => showRow(event.target.closest(".row")));
	}

	for (const type of ["pointerout", "focusout"]) {
		months.addEventListener(type, (event) => {

			if (!event.relatedTarget?.closest?.(".months .row")) {
				showRow(null);
			}
		});
	}

	for (const entry of RANGES) {
		const button = element("button", "", entry.label);

		button.type = "button";
		button.setAttribute("aria-pressed", String(entry.id === range));
		ranges.append(button);

		button.addEventListener("click", () => {

			if (range === entry.id) {
				return;
			}

			range = entry.id;
			localStorage.setItem(RANGE_KEY, range);
			ranges.querySelectorAll("button").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
			placeThumb(ranges, button, true);
			render(true);
		});
	}

	let moving = false;

	// Open or close with transforms only: the list slides by the height of the body while the body is uncovered from the top, both on the same curve.
	const setOpen = (open, animate) => {
		const months = document.querySelector(".months");
		const timing = {duration: 600, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards"};
		const still = !animate || matchMedia("(prefers-reduced-motion: reduce)").matches;

		toggle.textContent = open ? "Hide" : "Show";
		toggle.setAttribute("aria-expanded", String(open));
		localStorage.setItem(CHART_KEY, open ? "open" : "closed");

		if (open) {
			section.classList.add("open");
			render(false);
			placeThumb(ranges, ranges.querySelector('[aria-pressed="true"]'), false);

			if (still) {
				return;
			}

			const height = body.offsetHeight;
			const slides = [months.animate([{transform: `translateY(${-height}px)`}, {transform: "none"}], timing), body.animate([{clipPath: "inset(0 0 100% 0)", opacity: 0}, {clipPath: "inset(0 0 0 0)", opacity: 1}], timing)];

			moving = true;

			slides[0].finished.then(() => {
				slides.forEach((slide) => slide.cancel());
				moving = false;
			});

			return;
		}

		if (still) {
			section.classList.remove("open");

			return;
		}

		const height = body.offsetHeight;
		const slides = [months.animate([{transform: "none"}, {transform: `translateY(${-height}px)`}], timing), body.animate([{clipPath: "inset(0 0 0 0)", opacity: 1}, {clipPath: "inset(0 0 100% 0)", opacity: 0}], timing)];

		moving = true;

		// The list ends where it stands once the body is gone, so dropping the animations does not move it.
		slides[0].finished.then(() => {
			section.classList.remove("open");
			slides.forEach((slide) => slide.cancel());
			moving = false;
		});
	};

	toggle.addEventListener("click", () => {

		if (!moving) {
			setOpen(!section.classList.contains("open"), true);
		}
	});

	if (localStorage.getItem(CHART_KEY) === "open") {
		setOpen(true, false);
	}

	return {
		refresh: () => {

			if (section.classList.contains("open")) {
				render(true);
			}
		},
	};
}
