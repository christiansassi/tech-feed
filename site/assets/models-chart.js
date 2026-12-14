/**
 * Release chart of the Models page.
 *
 * A section always in view: beside the list on wide pages, where it follows the
 * scroll, and above it otherwise; the browser remembers the range. Inside: a
 * matrix of every followed lab over a range (1M, 3M, 6M, 9M, 1Y, All), most active first,
 * that scrolls past eight rows; the number of models they released and a line of
 * their releases together, on the same columns as the matrix. The list shows the
 * releases of the range. Hovering a row of the list lights its cell. A click or a tap on the name of a lab, a cell or a
 * period filters the list to those releases and keeps them lit until the same
 * click again; meanwhile hovers light nothing else.
 * models.js builds it once the models are loaded and refreshes it when the
 * followed labs change.
 */

const RANGE_KEY = "tech-feed:release-range";
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RANGES = [{id: "1m", label: "1M"}, {id: "3m", label: "3M"}, {id: "6m", label: "6M"}, {id: "9m", label: "9M"}, {id: "1y", label: "1Y"}, {id: "all", label: "All"}];

// Length of the entrance in seconds, the same for the line and the matrix, and of the fade of one cell.
const ENTER_SECONDS = 1.1;
const CELL_SECONDS = 0.35;
const easeOut = (k) => 1 - Math.pow(1 - k, 3);

/**
 * Return the periods of a range, oldest first, each with its bounds in Unix seconds and its labels.
 *
 * Every range ends with the current calendar period: 1M is the days of the
 * current month, up to its last day; 3M to 1Y are the current month and the
 * ones before it; All is every year since the first model.
 *
 * @param {string} range One of the ids in RANGES.
 * @param {number} firstYear Year of the oldest dated model, where the "all" range starts.
 * @returns {Array<{start: number, end: number, short: string, long: string, future: boolean}>} Periods of the range; future marks the days of 1M after today.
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
		const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

		for (let date = 1; date <= days; date++) {
			const first = new Date(now.getFullYear(), now.getMonth(), date);

			list.push({start: seconds(first), end: seconds(new Date(first.getFullYear(), first.getMonth(), date + 1)), short: day(first), long: `${day(first)}, ${first.getFullYear()}`, future: date > now.getDate()});
		}
	}

	// The ranges counted by month, with their length in months.
	const months = {"3m": 3, "6m": 6, "9m": 9, "1y": 12}[range];

	if (months) {

		for (let back = months - 1; back >= 0; back--) {
			const first = new Date(now.getFullYear(), now.getMonth() - back, 1);

			list.push({start: seconds(first), end: seconds(new Date(first.getFullYear(), first.getMonth() + 1, 1)), short: MONTH_NAMES[first.getMonth()], long: `${MONTH_NAMES[first.getMonth()]} ${first.getFullYear()}`, future: false});
		}
	}

	if (range === "all") {

		for (let year = firstYear; year <= now.getFullYear(); year++) {
			list.push({start: seconds(new Date(year, 0, 1)), end: seconds(new Date(year + 1, 0, 1)), short: String(year), long: String(year), future: false});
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
 * Build the release chart, insert it under the page header and keep it in step with the range, the pointer and the list.
 *
 * @param {Array<{lab: {slug: string, label: string}, model: object}>} entries Models from `loadModels`.
 * @param {function(): void} onFocus Called when a click on the chart sets or clears the filter of the list, or the range changes, so the caller can apply `keep` to the rows.
 * @returns {?{refresh: function(): void, keep: function(HTMLElement): boolean}} Handle that draws the chart again after the followed labs change and tests a row of the list against the range and the filter picked on the chart, or null when no model has a date.
 */
function buildReleaseChart(entries, onFocus) {
	if (!Array.isArray(entries)) {
		throw new TypeError("entries must be an array");
	}

	if (typeof onFocus !== "function") {
		throw new TypeError("onFocus must be a function");
	}

	const dated = entries.filter((entry) => Number.isInteger(entry.model.date));

	if (!dated.length) {
		return null;
	}

	const firstYear = new Date(Math.min(...dated.map((entry) => entry.model.date)) * 1000).getFullYear();
	const labels = new Map(dated.map((entry) => [entry.lab.slug, entry.lab.label]));

	const section = element("section", "release-chart");
	const heading = element("div", "heading");
	const body = element("div", "body");
	const top = element("div", "top");
	const headline = element("div", "headline");
	const count = element("span", "count", "0");
	const ranges = element("div", "ranges segmented");
	const plot = element("div", "plot");

	section.setAttribute("aria-label", "Model releases over time");
	ranges.setAttribute("role", "group");
	ranges.setAttribute("aria-label", "Range");

	headline.append(count, element("span", "unit", "models released"));
	ranges.append(element("span", "thumb"));
	top.append(headline, ranges);
	heading.append(element("span", "", "Releases"), element("span", "rule"));
	body.append(top, plot);
	section.append(heading, body);
	document.querySelector(".ledger > header").after(section);

	// The range of the last visit, or All.
	let range = RANGES.some((entry) => entry.id === localStorage.getItem(RANGE_KEY)) ? localStorage.getItem(RANGE_KEY) : "all";
	let periods = [];
	// Number of periods up to today; the ones after it are the days of 1M still to come.
	let live = 0;
	let counts = [];
	let moveTo = () => {};
	let matrix = null;
	let rowOf = new Map();
	let pointer = null;
	let rowStep = 0;
	let rowGap = 0;

	// Filter of the list picked by a click: the releases of one lab (or of every lab when null) between start and end, Unix seconds. whole marks a lab picked by its name, over the whole range.
	let focus = null;

	// Whether a row of the list is among the releases of a filter.
	const within = (row, filter) => {
		const date = Number(row.dataset.date);

		return (filter.lab === null || row.dataset.key === filter.lab) && date >= filter.start && date < filter.end;
	};

	// The list shows the releases of the range, so it matches the chart; rows without a date only under All.
	const inRange = (row) => (row.dataset.date ? Number(row.dataset.date) >= periods[0].start && Number(row.dataset.date) < periods.at(-1).end : range === "all");

	const keep = (row) => inRange(row) && (!focus || within(row, focus));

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
		const glow = document.createElementNS(ns, "svg");
		const slot = document.createElementNS(ns, "rect");
		const dot = element("span", "dot");
		// The days still to come keep their columns, but the line stops at today.
		const points = counts.slice(0, live).map((entry, position) => [x(position), y(entry.total)]);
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

		// On the line the lit period is cut by the area under the curve, flat past the first and the last point, so its top follows the line; the band carries it on over the matrix.
		glow.setAttribute("class", "glow");
		glow.setAttribute("viewBox", "0 0 1000 100");
		glow.setAttribute("preserveAspectRatio", "none");
		glow.innerHTML = `<defs><clipPath id="release-glow"><path d="M0,${points[0][1]}L${curve.slice(1)}L1000,${points.at(-1)[1]}L1000,100L0,100Z"/></clipPath></defs>`;
		slot.setAttribute("y", "0");
		slot.setAttribute("height", "100");
		slot.setAttribute("width", String(1000 / periods.length));
		slot.setAttribute("clip-path", "url(#release-glow)");
		glow.append(slot);
		line.append(glow, draw, dot);
		plot.replaceChildren(band, element("span", ""), line);

		// Every followed lab: most releases in the range at the top, then the labs without any, by name.
		const ranked = rankLabs(counts).map(([slug]) => slug);
		const idle = [...labels.keys()].filter((slug) => !HIDDEN_LABS.has(slug) && !ranked.includes(slug)).sort((a, b) => labels.get(a).localeCompare(labels.get(b)));
		const order = [...ranked, ...idle];
		const cellMax = Math.max(1, ...counts.flatMap((entry) => [...entry.labs.values()]));
		const grid = [];
		const names = [];
		const labs = element("div", "labs");
		const heatmap = element("div", "heatmap");

		matrix = element("div", "matrix");
		matrix.append(labs, heatmap);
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
				grid[row].push(cell);
			});

			labs.append(name);
			heatmap.append(cells);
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

		// Height of a row plus the gap to the next, so the pointer finds its row without measuring every row.
		rowGap = Number.parseFloat(getComputedStyle(heatmap).rowGap) || 0;
		rowStep = heatmap.firstElementChild ? heatmap.firstElementChild.offsetHeight + rowGap : 0;

		// Fade the edge of the matrix where more rows wait past it.
		const edges = () => {
			matrix.classList.toggle("more-above", matrix.scrollTop > 1);
			matrix.classList.toggle("more-below", matrix.scrollTop + matrix.clientHeight < matrix.scrollHeight - 1);
		};

		edges();

		aim = null;

		// A scroll that ends, or the visitor taking over the matrix, drops the target of the smooth scroll.
		for (const type of ["scrollend", "wheel", "touchstart"]) {
			matrix.addEventListener(type, () => {
				aim = null;
			}, {passive: true});
		}

		// At its top or bottom the matrix hands the wheel to the page at once; the browser would keep the rest of the gesture on the matrix.
		matrix.addEventListener("wheel", (event) => {
			const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
			const atTop = matrix.scrollTop <= 0;
			const atBottom = matrix.scrollTop + matrix.clientHeight >= matrix.scrollHeight - 1;

			if (!delta || event.ctrlKey || (delta < 0 && !atTop) || (delta > 0 && !atBottom)) {
				return;
			}

			event.preventDefault();
			scrollPage(delta);
		}, {passive: false});

		matrix.addEventListener("scroll", () => {
			edges();

			// The smooth scroll has arrived; scrollend is not in every browser yet.
			if (aim !== null && Math.abs(matrix.scrollTop - aim) < 1) {
				aim = null;
			}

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
			slot.setAttribute("x", String((left / line.clientWidth) * 1000 - 500 / periods.length));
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

		// Light what the pointer is on: the column of a period (row null), one cell (both set), or the whole row of a lab (position null). With lane, the row of the lab stays half clear around its cell: a model hovered in the list.
		moveTo = (position, row, lane = false) => {
			const whole = position === null && row !== null;

			// The cells lit, and the names of the labs that released something there.
			const rows = position === null ? [] : row === null ? grid.map((_, index) => index) : [row];
			const cells = rows.map((index) => grid[index][position]);
			const released = whole ? [names[row]] : rows.filter((index) => grid[index][position].dataset.value !== "0").map((index) => names[index]);

			// The heatmap dims under one mask, with a window left clear over the column or the cell and a lane over the row of the lab: one layer to paint instead of a transition per cell. Measure before any write, so the page is not laid out twice.
			const origin = heatmap.getBoundingClientRect();
			const box = cells.length ? cells[0].getBoundingClientRect() : null;
			const band = row !== null && (whole || lane) ? heatmap.children[row].getBoundingClientRect() : null;

			plot.classList.toggle("hovering", position !== null || whole);
			plot.classList.toggle("single", row !== null);
			plot.classList.toggle("lane", band !== null && !whole);
			plot.classList.toggle("whole", whole);
			lit.forEach((node) => node.classList.remove("on"));
			lit = [];

			if (position === null) {
				cancelAnimationFrame(frame);
				frame = 0;
				last = 0;
				shown = null;
				column = null;
			}

			heatmap.style.setProperty("--hole-x", box ? `${box.left - origin.left}px` : "0px");
			heatmap.style.setProperty("--hole-y", box && row !== null ? `${box.top - origin.top}px` : "0px");
			heatmap.style.setProperty("--hole-w", box ? `${box.width}px` : "0px");
			heatmap.style.setProperty("--hole-h", !box ? "0px" : row === null ? "100%" : `${box.height}px`);
			heatmap.style.setProperty("--lane-y", band ? `${band.top - origin.top}px` : "0px");
			heatmap.style.setProperty("--lane-h", band ? `${band.height}px` : "0px");
			heatmap.style.setProperty("--lane-alpha", whole ? "1" : "0.45");

			if (position === null && !whole) {
				setCount(rangeTotal());

				return;
			}

			lit = [...cells, ...released];
			lit.forEach((node) => node.classList.add("on"));

			if (whole) {
				setCount(grid[row].reduce((sum, cell) => sum + Number(cell.dataset.value), 0));

				return;
			}

			tip.textContent = periods[position].long;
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

		// Without a dated model from a followed lab there is nothing to plot, and the list shows its empty state alone.
		section.hidden = !followed.length;

		periods = rangePeriods(range, firstYear);
		live = periods.filter((period) => !period.future).length;
		counts = countReleases(followed, periods);
		plot.dataset.at = "null";

		// A lab picked by its name keeps its filter over the new range; a cell or a period belonged to the old one.
		if (focus) {
			focus = focus.whole && !HIDDEN_LABS.has(focus.lab) ? {...focus, start: periods[0].start, end: periods.at(-1).end} : null;
		}

		// The list follows the new range; on the first render the caller applies the filter itself.
		if (fade) {
			applyFocus();
		}

		countTo(count, rangeTotal());

		if (!fade) {
			fillPlot();

			return;
		}

		plot.classList.add("swapping");

		setTimeout(() => {
			plot.classList.remove("swapping", "ready", "settled", "hovering", "single", "lane", "whole");
			fillPlot();

			if (focus) {
				showFocus();
			}
		}, 180);
	};

	// The key of what the pointer is on: the period under it; on a visible row of the matrix also the lab, for one cell, and on the name of a lab the whole row. The gaps between rows belong to the nearest row, so moving down a column never flickers.
	const locate = (event) => {
		const line = plot.querySelector(".line");

		if (!line || plot.classList.contains("swapping")) {
			return null;
		}

		const box = line.getBoundingClientRect();
		const view = matrix.getBoundingClientRect();
		const position = Math.floor(((event.clientX - box.left) / box.width) * periods.length);
		const at = position >= 0 && position < live ? position : null;
		const inside = event.clientY >= view.top && event.clientY < view.bottom;
		const offset = event.clientY - view.top + matrix.scrollTop;
		const slot = rowStep ? Math.floor((offset + rowGap / 2) / rowStep) : -1;
		const onName = event.clientX < box.left;
		const row = (at === null && !onName) || !inside || slot < 0 || slot >= rowOf.size ? -1 : slot;
		return {key: onName ? `name:${row}` : `${at}:${row}`, at: onName ? null : at, row: row < 0 ? null : row};
	};

	// Dim the rows of the list outside a filter, as a hover on a row does, or undim them all with null.
	const light = (filter) => {
		const list = document.querySelector(".months");

		list.classList.toggle("lit", filter !== null);

		for (const row of list.querySelectorAll(".row")) {
			row.classList.toggle("lit", filter !== null && within(row, filter));
		}
	};

	// Light what the pointer is on, and in the list the rows a click there would keep, unless a filter picked by a click holds the light.
	const pick = (event) => {
		const spot = focus ? null : locate(event);

		if (spot && spot.key !== plot.dataset.at) {
			plot.dataset.at = spot.key;
			moveTo(spot.at, spot.row);
			light(filterOf(spot));
		}
	};

	// Light what the filter of the list shows: the row of a lab, one cell, or the column of a period.
	const showFocus = () => {
		const row = focus.lab === null ? null : rowOf.get(focus.lab) ?? null;

		plot.dataset.at = focus.whole ? `name:${row}` : `${focus.at}:${row ?? -1}`;
		moveTo(focus.whole ? null : focus.at, row);
	};

	// The pointer left: the light goes back to the filter, or off without one.
	const release = () => {
		pointer = null;

		if (focus) {
			return;
		}

		plot.dataset.at = "null";
		moveTo(null, null);
		light(null);
	};

	// Whether the last press was a finger, since a click does not tell in every browser.
	let tapped = false;

	plot.addEventListener("pointerdown", (event) => {
		tapped = event.pointerType === "touch";
	});

	plot.addEventListener("click", (event) => {
		const spot = locate(event);

		if (!spot) {
			return;
		}

		choose(spot);
		light(null);

		if (focus) {
			showFocus();

			return;
		}

		// The filter is off: a mouse lights what it is on again, a finger lets go.
		plot.dataset.at = "null";

		if (tapped) {
			release();
		} else {
			pick(event);
		}
	});

	plot.addEventListener("pointermove", (event) => {

		if (event.pointerType === "touch") {
			return;
		}

		pointer = event;
		pick(event);
	});

	plot.addEventListener("pointerleave", (event) => {

		if (event.pointerType !== "touch") {
			release();
		}
	});

	// Where a smooth scroll of the matrix is going, or null when none is running.
	let aim = null;
	let pageAim = null;
	let lastWheel = 0;

	// Scroll the page by a wheel step taken from the matrix: small steps (a touchpad) at once, wheel notches smoothly, adding up while one is still running.
	const scrollPage = (delta) => {
		const page = document.scrollingElement;
		const now = performance.now();
		const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

		if (now - lastWheel > 300) {
			pageAim = null;
		}

		lastWheel = now;

		if (Math.abs(delta) < 50 || still) {
			pageAim = null;
			page.scrollTop += delta;

			return;
		}

		pageAim = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, (pageAim === null ? page.scrollTop : pageAim) + delta));
		page.scrollTo({top: pageAim, behavior: "smooth"});
	};

	// Bring a row of the matrix into view by scrolling the matrix only, never the page. A row counts as in view where a running scroll will stop, not where it is now, or the running scroll would carry it out again.
	const reveal = (row) => {
		const cells = matrix.querySelector(".heatmap").children[row];
		const top = cells.offsetTop;
		const from = aim === null ? matrix.scrollTop : aim;

		if (top >= from && top + cells.offsetHeight <= from + matrix.clientHeight) {
			return;
		}

		const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const target = Math.max(0, Math.min(matrix.scrollHeight - matrix.clientHeight, top - (matrix.clientHeight - cells.offsetHeight) / 2));

		aim = still ? null : target;
		matrix.scrollTo({top: target, behavior: still ? "auto" : "smooth"});
	};

	// A row of the list under the pointer or the focus lights its cell, as a hover on the cell would; the pointer on the plot and a filter picked on it come first.
	const showRow = (row) => {

		if (!matrix || plot.classList.contains("swapping") || pointer || focus) {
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

		moveTo(position, lab, true);
		reveal(lab);
	};

	const months = document.querySelector(".months");

	// The months of a filtered list hold few of their rows, so their height is no longer guessed from the row count while they are off screen.
	// A shorter list makes the page shorter, which pulls the page and with it the chart down under the pointer, so a second click would land on another spot: the page scrolls back by what the chart moved. Then, while the chart stays where it is, the page scrolls up until the first month of the list is level with the chart heading, as before any scroll.
	const applyFocus = () => {
		const page = document.scrollingElement;
		const before = section.getBoundingClientRect().top;

		months.classList.toggle("focused", focus !== null);
		onFocus();

		const moved = section.getBoundingClientRect().top - before;

		if (moved) {
			page.scrollTop += moved;
		}

		const first = months.querySelector(".month:not(.filtered), .empty:not([hidden])");
		const above = first ? heading.getBoundingClientRect().top - first.getBoundingClientRect().top : 0;

		if (focus && above > 0) {
			page.scrollTop -= above;
		}
	};

	// The filter of a spot from locate, or null on a spot that has none, such as the name column outside the rows or a cell without releases.
	const filterOf = ({key, at, row}) => {
		const whole = key.startsWith("name:");

		if (whole ? row === null : at === null) {
			return null;
		}

		const lab = row === null ? null : [...rowOf.keys()][row];
		const releases = whole ? counts.reduce((sum, count) => sum + (count.labs.get(lab) || 0), 0) : lab === null ? counts[at].total : counts[at].labs.get(lab) || 0;

		// A spot without releases filters nothing: the list would show only its empty state.
		if (!releases) {
			return null;
		}

		return {lab, whole, at, start: periods[whole ? 0 : at].start, end: periods[whole ? periods.length - 1 : at].end};
	};

	// Filter the list to a spot from locate: the releases of a lab in the range, of a lab in a period, or of every lab in a period. The same pick again clears the filter.
	const choose = (spot) => {
		const next = filterOf(spot);

		if (next === null) {
			return;
		}

		const same = focus && focus.lab === next.lab && focus.start === next.start && focus.end === next.end;

		focus = same ? null : next;
		applyFocus();
	};
	let queued = null;
	let queuedFrame = 0;

	// The pointer can cross many rows in one frame, above all while the page scrolls under it: only the last one is shown.
	const queueRow = (row) => {
		queued = row;

		if (!queuedFrame) {
			queuedFrame = requestAnimationFrame(() => {
				queuedFrame = 0;
				showRow(queued);
			});
		}
	};

	for (const type of ["pointerover", "focusin"]) {
		months.addEventListener(type, (event) => queueRow(event.target.closest(".row")));
	}

	for (const type of ["pointerout", "focusout"]) {
		months.addEventListener(type, (event) => {

			if (!event.relatedTarget?.closest?.(".months .row")) {
				queueRow(null);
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

	render(false);
	placeThumb(ranges, ranges.querySelector('[aria-pressed="true"]'), false);

	return {
		refresh: () => render(true),
		keep,
	};
}
