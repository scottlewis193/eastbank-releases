"use strict";

// The theme is set before the page is drawn, so that it never flashes the other one.
const root = document.documentElement;
const darkSystem = matchMedia("(prefers-color-scheme: dark)");
let chosen = null;
try { chosen = localStorage.getItem("theme"); } catch {}

function paintTheme() {
	const dark = chosen ? chosen === "dark" : darkSystem.matches;
	root.dataset.theme = dark ? "dark" : "light";
	const button = document.getElementById("theme");
	if (button) button.textContent = dark ? "Light" : "Dark";
	if (button) button.setAttribute("aria-label", `Use the ${dark ? "light" : "dark"} theme`);
}
paintTheme();
darkSystem.addEventListener("change", paintTheme);

let entries = null;
let onReady = null;

function wikiIndex(found) {
	entries = found.map(entry => ({ ...entry, title: fold(entry.head || entry.page), about: fold(entry.page), body: fold(entry.text) }));
	if (onReady) onReady();
}

function loadIndex() {
	if (entries || document.getElementById("search-index")) return;
	const script = document.createElement("script");
	script.id = "search-index";
	script.src = "search-index.js";
	document.head.append(script);
}

function fold(text) {
	return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f’']/g, "");
}

// 2 for the whole word, 1 for a word that begins with it, 0 for neither.
function match(text, word) {
	let best = 0;
	for (let at = text.indexOf(word); at >= 0 && best < 2; at = text.indexOf(word, at + 1))
		if (at === 0 || !/[a-z0-9]/.test(text[at - 1])) best = /[a-z0-9]/.test(text[at + word.length] || " ") ? 1 : 2;
	return best;
}

// "service" also finds "servicing", and "licences" finds "licence".
function stem(word) {
	return word.replace(/^(.{4,}?)(ing|es|e|s)$/, "$1");
}

const SMALL = new Set("a an and are at can do does for from how i in is it my of on or the to what when where who why with you your".split(" "));

function find(query) {
	const typed = fold(query).split(/[^a-z0-9.-]+/).filter(Boolean);
	const telling = typed.filter(word => !SMALL.has(word));
	const words = (telling.length ? telling : typed).map(stem);
	if (!words.length) return [];
	const found = [];
	for (const entry of entries) {
		let score = entry.head ? 0 : 1;
		let every = true;
		for (const word of words) {
			const worth = 10 * match(entry.title, word) + 4 * match(entry.about, word) + match(entry.body, word);
			if (!worth) { every = false; break; }
			score += worth;
		}
		if (every) found.push({ entry, words, score });
	}
	return found.sort((a, b) => b.score - a.score).slice(0, 12);
}

// The words round the first match, with every match marked.
function excerpt({ entry, words }) {
	const text = entry.text;
	const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${words.map(word => word.replace(/[.\-]/g, "\\$&")).join("|")})`, "giu");
	const first = Math.max(0, text.search(pattern));
	let from = first < 40 ? 0 : text.indexOf(" ", first - 40) + 1;
	const part = document.createElement("p");
	const to = text.length > from + 130 ? text.lastIndexOf(" ", from + 130) : text.length;
	const piece = (from ? "… " : "") + text.slice(from, to) + (to < text.length ? " …" : "");
	piece.split(pattern).forEach((bit, at) => {
		if (at % 2) {
			const mark = document.createElement("mark");
			mark.textContent = bit;
			part.append(mark);
		} else part.append(bit);
	});
	return part;
}

document.addEventListener("DOMContentLoaded", () => {
	paintTheme();
	document.getElementById("theme").addEventListener("click", () => {
		chosen = root.dataset.theme === "dark" ? "light" : "dark";
		try { localStorage.setItem("theme", chosen); } catch {}
		paintTheme();
	});

	// The list of pages stays open where there is room beside the page.
	const list = document.querySelector(".pages");
	const wide = matchMedia("(min-width: 60rem)");
	const settle = () => { list.open = wide.matches; };
	settle();
	wide.addEventListener("change", settle);

	const field = document.getElementById("search");
	const results = document.getElementById("results");
	let current = -1;

	function show() {
		const query = field.value.trim();
		results.replaceChildren();
		current = -1;
		field.removeAttribute("aria-activedescendant");
		const open = Boolean(query) && entries !== null;
		results.hidden = !open;
		field.setAttribute("aria-expanded", String(open));
		if (!open) return;
		const found = find(query);
		found.forEach((match, at) => {
			const link = document.createElement("a");
			link.href = match.entry.url;
			link.id = `result-${at}`;
			link.setAttribute("role", "option");
			const name = document.createElement("strong");
			name.textContent = match.entry.page + (match.entry.head ? `: ${match.entry.head}` : "");
			link.append(name, excerpt(match));
			results.append(link);
		});
		if (!found.length) {
			const none = document.createElement("p");
			none.className = "none";
			none.textContent = `Nothing about “${query}”. Try one word, such as “bus” or “licence”.`;
			results.append(none);
		}
	}

	function step(by) {
		const links = [...results.querySelectorAll("a")];
		if (!links.length) return;
		current = (current + by + links.length) % links.length;
		links.forEach((link, at) => link.setAttribute("aria-selected", String(at === current)));
		links[current].scrollIntoView({ block: "nearest" });
		field.setAttribute("aria-activedescendant", links[current].id);
	}

	onReady = show;
	field.addEventListener("focus", () => { loadIndex(); show(); });
	field.addEventListener("input", () => { loadIndex(); show(); });
	field.addEventListener("keydown", event => {
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			step(event.key === "ArrowDown" ? 1 : -1);
		} else if (event.key === "Enter") {
			const link = results.querySelectorAll("a")[Math.max(0, current)];
			if (link) link.click();
		} else if (event.key === "Escape") {
			field.value = "";
			show();
		}
	});
	results.addEventListener("click", () => { results.hidden = true; field.blur(); });
	document.addEventListener("click", event => {
		if (!event.target.closest(".search")) results.hidden = true;
	});
	document.addEventListener("keydown", event => {
		if (event.key === "/" && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
			event.preventDefault();
			field.focus();
		}
	});
});
