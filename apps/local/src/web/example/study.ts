import {
  createElement,
  PanelLeft,
  Notebook,
  SlidersHorizontal,
  Play,
  ChevronDown,
  Copy,
  Check,
  Download,
  Expand,
  X,
  Moon,
  Sun,
  Keyboard,
  Dices,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
} from "lucide";
import { light, renderScene, swatches, type Parameters, type Study } from "./art";

const glyphs = {
  PanelLeft,
  Notebook,
  SlidersHorizontal,
  Play,
  ChevronDown,
  Copy,
  Check,
  Download,
  Expand,
  X,
  Moon,
  Sun,
  Keyboard,
  Dices,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
};
type Icon = keyof typeof glyphs;
function icon(key: Icon) {
  return createElement(glyphs[key], {
    width: 17,
    height: 17,
    "stroke-width": 1.65,
    "aria-hidden": "true",
  }).outerHTML;
}
function button(action: string, glyph: Icon, label: string, caption = "") {
  return `<button data-do="${action}" title="${label}" aria-label="${label}">${icon(glyph)}${caption}</button>`;
}
const books = {
  dunes: [
    "Dune studies",
    "A study of light and texture across three procedurally generated landscapes.",
  ],
  peaks: ["Alpine light", "Layered ridgelines under three different skies."],
  waves: ["Tidal forms", "Color and rhythm in a series of overlapping waves."],
};
const names = Object.keys(books) as Study[];
const files = ["landscape.ts", "palette.ts", "contact-sheet.ts"];
const root = document.querySelector<HTMLElement>("#study")!;
const find = <T extends HTMLElement = HTMLElement>(query: string) =>
  document.querySelector<T>(query)!;
const read = (key: string) => {
  try {
    return localStorage.getItem("astryx." + key);
  } catch {
    return null;
  }
};
function save(key: string, value: string) {
  try {
    localStorage.setItem("astryx." + key, value);
  } catch {
    find("#saved").textContent = "Session only";
  }
}
function source(kind: Study, params: Parameters) {
  return `const series = ${kind}({
  seed: ${params.seed}, layers: ${params.layers}, grain: ${params.grain},
  light: ${JSON.stringify(params.light).replaceAll('","', '", "')}
})`;
}
function defaults(kind: Study) {
  const params: Parameters = {
    seed: 42,
    layers: 6,
    grain: 0.18,
    light: ["Dawn", "Dusk", "Midnight"],
  };
  if (kind === "peaks")
    Object.assign(params, { seed: 361, layers: 8, light: ["Mist", "Dawn", "Dusk"] });
  if (kind === "waves")
    Object.assign(params, { seed: 98, layers: 7, light: ["Midnight", "Mist", "Ember"] });
  return [
    source(kind, params),
    "const colors = palette(series, { count: 6 })",
    "const sheet = contactSheet(series, { gap: 12 })",
  ];
}
let current: Study = "dunes";
let params: Parameters;
let images: HTMLCanvasElement[] = [];
let selected = 0;

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const cellMarkup = files
  .map(
    (file, i) => `
<article id="cell-${i}" data-index="${i}">
 <header>
  ${button("run", "Play", "Run " + file)} <span class="ts">TS</span>${file}
  <span class="timing"></span>
  ${button("copy", "Copy", "Copy code")}${button("fold", "ChevronDown", "Toggle code")}
 </header>
 <div class="editor"><pre class="lines" aria-hidden="true"></pre><div class="code"><pre aria-hidden="true"></pre><textarea autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" wrap="off" aria-label="Edit ${file}"></textarea></div></div>
 <div class="error" role="alert" hidden></div>
 <section class="out" id="out-${i}"></section>
</article>`,
  )
  .join("");
root.innerHTML = `
<aside>
  <div class="logo"><span class="astryx-mark" aria-hidden="true"></span>Astryx ${button("panel", "PanelLeft", "Close sidebar")}</div>
  <nav><h2>Notebooks</h2>
  ${names.map((k) => button(k, "Notebook", books[k][0], books[k][0])).join("")}
  <h2>Cells</h2>
  ${files.map((file, i) => `<a href="#cell-${i}"><span class="ts">TS</span>${file}</a>`).join("")}</nav>
  <footer>${button("keys", "Keyboard", "Keyboard shortcuts", "Shortcuts")}${button("theme", "Moon", "Switch theme")}</footer>
</aside>
<button id="scrim" data-do="panel" aria-label="Dismiss sidebar"></button>
<div class="workspace">
 <div class="bar">
  <button data-do="panel" aria-label="Open sidebar" title="Open sidebar"><span class="astryx-mark" aria-hidden="true"></span></button><span class="crumb">Notebooks</span><span class="slash">/</span><span id="file"></span>
  <span id="saved" title="Changes saved in this browser">${icon("CloudCheck")} Saved</span>
  ${button("settings", "SlidersHorizontal", "Parameters", "<span>Parameters</span>")}
  ${button("all", "Play", "Run all cells", "Run all")}
 </div>
 <main>
  <div class="heading"><h1></h1>${button("shuffle", "Dices", "Randomize seed", "Shuffle")}</div>
  <p id="description"></p>
  <div id="settings" hidden></div>
  ${cellMarkup}
 </main>
</div>
<dialog id="viewer"><header><strong></strong>${button("download", "Download", "Save PNG")}${button("close", "X", "Close preview")}</header>
<div id="large"></div>
<div class="switch">${button("prev", "ChevronLeft", "Previous image")}<span></span>${button("next", "ChevronRight", "Next image")}</div>
</dialog>
<dialog id="help"><header><strong>Shortcuts</strong>${button("close", "X", "Close shortcuts")}</header>
<p>Run focused cell <kbd>Shift + Enter</kbd></p><p>Run all cells <kbd>⌘ / Ctrl + Enter</kbd></p><p>Browse preview <kbd>← / →</kbd></p><p>Close preview <kbd>Esc</kbd></p>
<p class="note">This browser example accepts the three shown functions. Edit their arguments or use Parameters. Changes stay in this browser.</p>
${button("reset", "RotateCcw", "Restore example", "Restore current example")}</dialog>
<div role="status" id="toast"></div>`;
const cells = Array.from(document.querySelectorAll<HTMLElement>("article"));
const inputs = cells.map((cell) => cell.querySelector("textarea")!);
const viewer = find<HTMLDialogElement>("#viewer");
const settings = find("#settings");
let timeout = 0;
function toast(message: string) {
  const target = find("#toast");
  target.textContent = message;
  target.classList.add("show");
  clearTimeout(timeout);
  timeout = window.setTimeout(() => target.classList.remove("show"), 1900);
}
function paint(input: HTMLTextAreaElement) {
  const code = input.value;
  const lines = code.split("\n").length;
  input.parentElement!.style.height = lines * 23 + "px";
  input.closest(".editor")!.querySelector(".lines")!.textContent = Array.from(
    { length: lines },
    (_, i) => i + 1,
  ).join("\n");
  input.previousElementSibling!.innerHTML = esc(code).replace(
    /"[^"\n]*"|\bconst\b|\b\w+(?=\()|\b\d+(?:\.\d+)?\b/g,
    (t) => {
      const name = t.startsWith('"')
        ? "str"
        : t === "const"
          ? "keyword"
          : /^\d/.test(t)
            ? "num"
            : "fn";
      return '<span class="' + name + '">' + t + "</span>";
    },
  );
}
function record() {
  save(current, JSON.stringify(inputs.map((input) => input.value)));
}
function setSource(i: number, text: string) {
  inputs[i].value = text;
  paint(inputs[i]);
}
function parseParams(code: string) {
  const match = code.trim().match(/^const\s+series\s*=\s*(\w+)\s*\(\s*({[\s\S]*})\s*\);?$/);
  if (!match || match[1] !== current)
    throw Error("Use const series = " + current + "({ seed, layers, grain, light })");
  let p: Parameters;
  try {
    p = JSON.parse(
      match[2]
        .replace(/(\w+)\s*:/g, '"$1":')
        .replaceAll("'", '"')
        .replace(/,\s*([}\]])/g, "$1"),
    );
  } catch {
    throw Error("Check the commas, quotes and braces in the landscape settings.");
  }
  if (!Number.isInteger(p.seed) || p.seed < 0 || p.seed > 99999)
    throw Error("Seed must be an integer from 0 to 99999.");
  if (!Number.isInteger(p.layers) || p.layers < 2 || p.layers > 12) throw Error("Use 2–12 layers.");
  if (typeof p.grain !== "number" || p.grain < 0 || p.grain > 1)
    throw Error("Grain must be between 0 and 1.");
  if (
    !Array.isArray(p.light) ||
    p.light.length !== 3 ||
    !p.light.every((name) => Object.hasOwn(light, name))
  )
    throw Error("Choose three lights from " + Object.keys(light).join(", ") + ".");
  if (Object.keys(p).length !== 4)
    throw Error("Supported parameters are seed, layers, grain and light.");
  return p;
}
function drawGallery() {
  const gallery = find("#out-0");
  gallery.replaceChildren();
  images = params.light.map((time, i) => {
    const canvas = renderScene(current, params, time, i);
    const item = document.createElement("button");
    item.dataset.do = "view";
    item.dataset.image = String(i);
    item.setAttribute("aria-label", "Expand " + time);
    item.innerHTML = "<span>" + time + "</span>" + icon("Expand");
    item.prepend(canvas);
    gallery.append(item);
    return canvas;
  });
}
function drawPalette() {
  const m = inputs[1].value
    .trim()
    .match(/^const\s+colors\s*=\s*palette\(\s*series\s*,\s*{\s*count:\s*(\d+)\s*}\s*\);?$/);
  if (!m || Number(m[1]) < 2 || Number(m[1]) > 10)
    throw Error("Set count from 2 to 10 in palette(series, { count: 6 }).");
  const count = Number(m[1]);
  find("#out-1").innerHTML = images
    .map(
      (canvas, i) =>
        `<div><span>${params.light[i]}</span><div class="colors">${swatches(canvas, count)
          .map(
            (hex) =>
              `<button data-do="hex" title="Copy ${hex}" aria-label="Copy ${hex}" data-hex="${hex}" style="background:${hex}"></button>`,
          )
          .join("")}</div></div>`,
    )
    .join("");
}
function drawSheet() {
  const m = inputs[2].value
    .trim()
    .match(/^const\s+sheet\s*=\s*contactSheet\(\s*series\s*,\s*{\s*gap:\s*(\d+)\s*}\s*\);?$/);
  if (!m || Number(m[1]) > 120)
    throw Error("Set gap from 0 to 120 in contactSheet(series, { gap: 12 }).");
  const gap = Number(m[1]);
  const sheet = document.createElement("canvas");
  sheet.width = images[0].width * 3 + gap * 2;
  sheet.height = images[0].height;
  const ctx = sheet.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  images.forEach((canvas, i) => ctx.drawImage(canvas, i * (canvas.width + gap), 0));
  const output = find("#out-2");
  output.innerHTML = button("sheet", "Download", "Download contact sheet", "Download PNG");
  output.prepend(sheet);
}
function run(start = 0) {
  const jobs = [
    () => {
      params = parseParams(inputs[0].value);
      drawGallery();
      fillSettings();
    },
    drawPalette,
    drawSheet,
  ];
  let passed = true;
  for (const i of start === 0 ? [0, 1, 2] : [start]) {
    const status = cells[i].querySelector(".timing")!;
    const error = cells[i].querySelector<HTMLElement>(".error")!;
    const t = performance.now();
    try {
      if (i && (!images.length || cells[0].classList.contains("stale")))
        throw Error("Run landscape.ts first.");
      jobs[i]();
      cells[i].classList.remove("stale");
      error.hidden = true;
      status.innerHTML = icon("Check") + Math.max(1, Math.round(performance.now() - t)) + " ms";
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        find("#out-" + i).animate([{ opacity: 0.54 }, { opacity: 1 }], { duration: 320 });
    } catch (err) {
      passed = false;
      error.hidden = false;
      error.textContent = (err as Error).message;
      status.textContent = "Check code";
      cells[i].classList.add("stale");
      if (i === 0) break;
    }
  }
  return passed;
}
function fillSettings() {
  settings.innerHTML = `<label>Seed<input type="number" id="seed" value="${params.seed}" min="0" max="99999" required></label>
    <label>Layers<input type="number" id="layers" value="${params.layers}" min="2" max="12" required></label>
    <label>Grain<input type="number" id="grain" value="${params.grain}" step="any" min="0" max="1" required></label>
    ${button("apply", "Check", "Apply parameters", "Apply")}`;
}
function openBook(book: Study, reset = false) {
  current = book;
  const [name, description] = books[book];
  document.title = name + " · Astryx";
  find("h1").textContent = name;
  find("#description").textContent = description;
  find("#file").textContent = name.toLowerCase().replaceAll(" ", "-") + ".astryx";
  names.forEach((k) => find('[data-do="' + k + '"]').classList.toggle("active", k === book));
  const saved = read(current);
  let code = defaults(current);
  if (saved && !reset) {
    try {
      const values: unknown = JSON.parse(saved);
      if (
        Array.isArray(values) &&
        values.length === inputs.length &&
        values.every((v) => typeof v === "string")
      )
        code = values;
    } catch {
      toast("Opened default settings");
    }
  }
  images = [];
  cells.forEach((cell, i) => {
    cell.classList.remove("folded", "stale");
    find("#out-" + i).replaceChildren();
    cell.querySelector<HTMLElement>(".error")!.hidden = true;
    cell.querySelector(".timing")!.textContent = "";
    setSource(i, code[i]);
  });
  params = parseParams(defaults(current)[0]);
  fillSettings();
  run();
  if (reset || !saved) record();
  root.classList.remove("open");
  window.scrollTo(0, 0);
}
function view(i: number) {
  selected = (i + images.length) % images.length;
  const image = new Image();
  image.src = images[selected].toDataURL();
  image.alt = params.light[selected];
  find("#large").replaceChildren(image);
  find("#viewer strong").textContent = books[current][0] + " / " + image.alt;
  find(".switch span").textContent = selected + 1 + " / 3";
  if (!viewer.open) viewer.showModal();
}
function download(canvas: HTMLCanvasElement, name: string) {
  const a = document.createElement("a");
  a.href = canvas.toDataURL();
  a.download = current + "-" + params.seed + "-" + name + ".png";
  a.click();
}
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(text.startsWith("#") ? text + " copied" : "Code copied");
  } catch {
    window.prompt("Copy selection", text);
  }
}
function switchTheme(dark: boolean) {
  document.documentElement.classList.toggle("night", dark);
  find('[data-do="theme"]').innerHTML = icon(dark ? "Sun" : "Moon");
  save("theme", dark ? "dark" : "light");
}
inputs.forEach((input, i) => {
  input.oninput = () => {
    paint(input);
    record();
    for (const index of i === 0 ? [0, 1, 2] : [i]) {
      cells[index].classList.add("stale");
      cells[index].querySelector(".timing")!.textContent = "Edited";
    }
  };
  input.onscroll = () => {
    input.previousElementSibling!.scrollLeft = input.scrollLeft;
  };
});
root.onclick = (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("nav a")) root.classList.remove("open");
  const btn = target.closest<HTMLButtonElement>("button");
  if (!btn) return;
  const i = Number(btn.closest("article")?.dataset.index ?? 0);
  const action = btn.dataset.do!;
  if (names.includes(action as Study)) {
    openBook(action as Study);
    return;
  }
  switch (action) {
    case "panel":
      root.classList.toggle(matchMedia("(max-width: 850px)").matches ? "open" : "collapsed");
      break;
    case "theme":
      switchTheme(!document.documentElement.classList.contains("night"));
      break;
    case "keys":
      find<HTMLDialogElement>("#help").showModal();
      break;
    case "reset":
      find<HTMLDialogElement>("#help").close();
      openBook(current, true);
      break;
    case "settings":
      if (settings.hidden) {
        try {
          params = parseParams(inputs[0].value);
          fillSettings();
        } catch {
          toast("Showing last valid parameters");
        }
      }
      settings.hidden = !settings.hidden;
      btn.classList.toggle("active", !settings.hidden);
      break;
    case "apply": {
      if (![...settings.querySelectorAll("input")].every((field) => field.reportValidity())) return;
      const values = Object.fromEntries(
        [...settings.querySelectorAll("input")].map((field) => [field.id, field.valueAsNumber]),
      );
      setSource(0, source(current, { ...params, ...values }));
      record();
      run();
      break;
    }
    case "shuffle":
      setSource(0, source(current, { ...params, seed: Math.floor(Math.random() * 10000) }));
      record();
      run();
      break;
    case "all":
      if (run()) toast("All cells ran");
      break;
    case "run":
      if (run(i)) toast(files[i] + " ran");
      break;
    case "copy":
      void copy(inputs[i].value);
      break;
    case "fold": {
      const folded = cells[i].classList.toggle("folded");
      btn.setAttribute("aria-expanded", String(!folded));
      break;
    }
    case "view":
      view(Number(btn.dataset.image));
      break;
    case "next":
      view(selected + 1);
      break;
    case "prev":
      view(selected - 1);
      break;
    case "close":
      btn.closest("dialog")!.close();
      break;
    case "download":
      download(images[selected], params.light[selected]);
      break;
    case "sheet":
      download(find<HTMLCanvasElement>("#out-2 canvas"), "sheet");
      break;
    case "hex":
      void copy(btn.dataset.hex!);
      break;
  }
};
document.onkeydown = (e) => {
  if (viewer.open) {
    if (e.key === "ArrowRight") view(selected + 1);
    if (e.key === "ArrowLeft") view(selected - 1);
    return;
  }
  if (e.key === "Escape") root.classList.remove("open");
  if (e.key !== "Enter") return;
  const index = inputs.indexOf(e.target as HTMLTextAreaElement);
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    run();
  } else if (e.shiftKey && index >= 0) {
    e.preventDefault();
    run(index);
  }
};
switchTheme(read("theme") === "dark");
openBook("dunes");
