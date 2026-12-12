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
import { light, renderScene, swatches, type Parameters } from "./art";

import { configure, defaults, validate, cellId, type Controls } from "./config";
import { graph } from "./graphs";
import { mount } from "./components";
import { Scaling, ChartSpline, Blocks } from "lucide";
const glyphs = {
  Scaling,
  ChartSpline,
  Blocks,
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
    "Generate three desert prints, sample their colors and compare the light.",
  ],
  math: ["Math playground", "Move the sliders to explore frequency, slope and polar curves."],
  web: [
    "Web components",
    "Play a loop and try a counter. Each custom element manages its own state.",
  ],
};
type Study = keyof typeof books;
const names = Object.keys(books) as Study[];
type Spec = [
  file: string,
  prefix: string,
  key: string,
  value: number,
  min: number,
  max: number,
  step: number,
];
const examples: Record<Study, Spec[]> = {
  dunes: [
    ["landscape.ts", "", "seed", 42, 0, 99999, 1],
    ["palette.ts", "const colors = palette(series, ", "count", 6, 2, 10, 1],
    ["compare.ts", "const split = compare(series, ", "position", 50, 0, 100, 1],
    ["contrast.ts", "const prints = grayscale(series, ", "contrast", 1.2, 0, 3, 0.1],
    ["contact-sheet.ts", "const sheet = contactSheet(series, ", "gap", 12, 0, 120, 1],
  ],
  math: [
    ["sine.ts", "const wave = sine(", "frequency", 2, 1, 6, 1],
    ["tangent.ts", "const line = tangent(", "point", 1, -2, 2, 0.05],
    ["rose.ts", "const curve = rose(", "factor", 5, 1, 10, 1],
  ],
  web: [
    ["sequencer.ts", 'mount("step-grid", ', "tempo", 108, 50, 200, 1],
    ["counter.ts", 'mount("step-counter", ', "start", 8, 0, 24, 1],
  ],
};
const initial: Parameters = {
  seed: 42,
  layers: 6,
  grain: 0.18,
  light: ["Dawn", "Dusk", "Midnight"],
};
function expression(spec: Spec, value = spec[3]) {
  return spec[1] + "{ " + spec[2] + ": " + value + " })";
}
function argument(spec: Spec, code: string) {
  const [, prefix, key, , min, max, step] = spec;
  const compact = code.replace(/\s+/g, "").replace(/;$/, "");
  const start = prefix.replace(/\s+/g, "") + "{" + key + ":";
  const token = compact.slice(start.length, -2);
  if (
    !compact.startsWith(start) ||
    !compact.endsWith("})") ||
    !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(token)
  )
    throw Error("Use " + expression(spec));
  const n = Number(token);
  if (n < min || n > max || Math.abs(n / step - Math.round(n / step)) > 1e-7)
    throw Error("Use " + key + " from " + min + " to " + max + " in steps of " + step + ".");
  return n;
}
let files: string[] = [];
let config = defaults();
let cleanups: (void | (() => void))[] = [];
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
let current: Study = "dunes";
let params: Parameters;
let images: HTMLCanvasElement[] = [];
let selected = 0;

const esc = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function cellMarkup() {
  return files
    .map(
      (file, i) => `
<article id="cell-${i}" data-index="${i}">
 <header>
  ${button("run", "Play", "Run " + file)} <span class="ts">TS</span>${file}
  <span class="timing"></span>
  ${button("override", "Scaling", "Output settings for " + file)}${button("copy", "Copy", "Copy code")}${button("fold", "ChevronDown", "Toggle code")}
 </header>
 <div class="editor"><pre class="lines" aria-hidden="true"></pre><div class="code"><pre aria-hidden="true"></pre><textarea autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" wrap="off" aria-label="Edit ${file}"></textarea></div></div>
 <div class="error" role="alert" hidden></div>
 <section class="out" id="out-${i}"></section>
</article>`,
    )
    .join("");
}
root.innerHTML = `
<aside>
  <div class="logo"><span class="astryx-mark" aria-hidden="true"></span>Astryx ${button("panel", "PanelLeft", "Close sidebar")}</div>
  <nav><h2>Notebooks</h2>
  ${names.map((k) => button(k, k === "math" ? "ChartSpline" : k === "web" ? "Blocks" : "Notebook", books[k][0], books[k][0])).join("")}
  <h2>Cells</h2>
  <div id="links"></div></nav>
  <footer>${button("keys", "Keyboard", "Keyboard shortcuts", "Shortcuts")}${button("theme", "Moon", "Switch theme")}</footer>
</aside>
<button id="scrim" data-do="panel" aria-label="Dismiss sidebar"></button>
<div class="workspace">
 <div class="bar">
  <button data-do="panel" aria-label="Open sidebar" title="Open sidebar"><span class="astryx-mark" aria-hidden="true"></span></button><span class="crumb">Notebooks</span><span class="slash">/</span><span id="file"></span>
  <span id="saved" title="Changes saved in this browser">${icon("CloudCheck")} Saved</span>
  ${button("settings", "SlidersHorizontal", "Config", "<span>Config</span>")}
  ${button("all", "Play", "Run all cells", "Run all")}
 </div>
 <main>
  <div class="heading"><h1></h1>${button("shuffle", "Dices", "Randomize seed", "Shuffle")}</div>
  <p id="description"></p>
  <div id="cells"></div>
 </main>
</div>
<dialog id="config"></dialog><dialog id="viewer"><header><strong></strong>${button("download", "Download", "Save PNG")}${button("close", "X", "Close preview")}</header>
<div id="large"></div>
<div class="switch">${button("prev", "ChevronLeft", "Previous image")}<span></span>${button("next", "ChevronRight", "Next image")}</div>
</dialog>
<dialog id="help"><header><strong>Shortcuts</strong>${button("close", "X", "Close shortcuts")}</header>
<p>Run focused cell <kbd>Shift + Enter</kbd></p><p>Run all cells <kbd>⌘ / Ctrl + Enter</kbd></p><p>Browse preview <kbd>← / →</kbd></p><p>Close preview <kbd>Esc</kbd></p>
<p class="note">Edit the arguments shown or open Config. This demo saves your changes in this browser. Use the local editor for general TypeScript.</p>
${button("reset", "RotateCcw", "Restore example", "Restore current example")}</dialog>
<div role="status" id="toast"></div>`;
let cells: HTMLElement[] = [];
let inputs: HTMLTextAreaElement[] = [];
const viewer = find<HTMLDialogElement>("#viewer");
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
    const canvas = renderScene(params, time, i);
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
function drawPalette(count: number) {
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
function compare(position: number) {
  const out = find("#out-2");
  out.innerHTML = `<div class="compare"></div><label class="control">${params.light[0]}<input type="range" aria-label="Compare light" min="0" max="100" value="${position}">${params.light[2]}</label>`;
  const panel = out.querySelector(".compare")!;
  const slider = out.querySelector("input")!;
  for (const i of [0, 2]) {
    const canvas = document.createElement("canvas");
    canvas.width = images[i].width;
    canvas.height = images[i].height;
    canvas.getContext("2d")!.drawImage(images[i], 0, 0);
    panel.append(canvas);
  }
  const update = () => out.style.setProperty("--split", slider.value + "%");
  slider.oninput = update;
  update();
}
function grayscale(contrast: number) {
  const out = find("#out-3");
  out.replaceChildren(
    ...images.map((image, i) => {
      const c = document.createElement("canvas");
      c.width = image.width;
      c.height = image.height;
      c.setAttribute("aria-label", params.light[i] + " monochrome");
      const ctx = c.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, c.width, c.height),
        data = pixels.data;
      for (let j = 0; j < data.length; j += 4) {
        const y = 0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2];
        data[j] = data[j + 1] = data[j + 2] = 128 + (y - 128) * contrast;
      }
      ctx.putImageData(pixels, 0, 0);
      return c;
    }),
  );
}
function drawSheet(gap: number) {
  const sheet = document.createElement("canvas");
  sheet.width = images[0].width * 3 + gap * 2;
  sheet.height = images[0].height;
  const ctx = sheet.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  images.forEach((canvas, i) => ctx.drawImage(canvas, i * (canvas.width + gap), 0));
  const output = find("#out-4");
  output.innerHTML = button("sheet", "Download", "Download contact sheet", "Download PNG");
  output.prepend(sheet);
}
function execute(i: number) {
  const spec = examples[current][i];
  if (current === "dunes" && i === 0) {
    params = parseParams(inputs[0].value);
    drawGallery();
    return;
  }
  const n = argument(spec, inputs[i].value);
  const out = find("#out-" + i);
  if (current === "math") return graph(out, (["sine", "tangent", "rose"] as const)[i], n);
  if (current === "web") return mount(out, i === 0 ? "step-grid" : "step-counter", spec[2], n);
  if (!images.length || cells[0].classList.contains("stale"))
    throw Error("Run landscape.ts first.");
  return [drawPalette, compare, grayscale, drawSheet][i - 1](n);
}
function affected(i?: number) {
  return i === undefined || (current === "dunes" && i === 0) ? files.map((_, j) => j) : [i];
}
function run(start?: number) {
  let passed = true;
  for (const i of affected(start)) {
    const status = cells[i].querySelector(".timing")!;
    const error = cells[i].querySelector<HTMLElement>(".error")!;
    const t = performance.now();
    try {
      const dispose = execute(i);
      cleanups[i]?.();
      cleanups[i] = dispose;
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
      if (current === "dunes" && i === 0) break;
    }
  }
  return passed;
}
function display(resetCode = false) {
  cells.forEach((cell, i) => {
    const local = config.cells[cellId(i)];
    const { width, height } = { ...config.display, ...local };
    const out = find("#out-" + i);
    out.style.width = typeof width === "number" ? width + "px" : width;
    out.style.height = typeof height === "number" ? height + "px" : height;
    cell.querySelector("[data-do=override]")!.classList.toggle("active", !!local);
    if (resetCode) {
      cell.classList.toggle("folded", !config.display.code);
      cell
        .querySelector("[data-do=fold]")!
        .setAttribute("aria-expanded", String(config.display.code));
    }
  });
}
function settings(index?: number) {
  const specs = examples[current];
  const values: Controls = {};
  let landscape = params;
  if (current === "dunes") {
    try {
      landscape = parseParams(inputs[0].value);
    } catch {
      /* Keep the last valid values. */
    }
    const { seed, layers, grain } = landscape;
    Object.assign(values, { seed, layers, grain });
  } else
    specs.forEach((spec, i) => {
      try {
        values[spec[2]] = argument(spec, inputs[i].value);
      } catch {
        values[spec[2]] = spec[3];
      }
    });
  configure(
    books[current][0],
    files,
    config,
    values,
    (draft, next) => {
      const edits = new Map<number, string>();
      if (current === "dunes") {
        if (Object.keys(next).some((k) => next[k] !== values[k])) {
          const raw = source(current, { ...landscape, ...next });
          parseParams(raw);
          edits.set(0, raw);
        }
      } else
        specs.forEach((spec, i) => {
          const key = spec[2];
          if (next[key] === values[key]) return;
          const raw = expression(spec, next[key]);
          argument(spec, raw);
          edits.set(i, raw);
        });
      const resetCode = config.display.code !== draft.display.code;
      config = draft;
      save(current + ".config", JSON.stringify(config));
      display(resetCode);
      edits.forEach((code, i) => {
        setSource(i, code);
        run(i);
      });
      if (edits.size) record();
      toast("Config applied");
    },
    index,
  );
}
function openBook(book: Study, reset = false) {
  cleanups.forEach((fn) => fn?.());
  cleanups = [];
  current = book;
  const [name, description] = books[book];
  const specs = examples[current];
  files = specs.map((s) => s[0]);
  root.dataset.book = book;
  document.title = name + " · Astryx";
  find("h1").textContent = name;
  find("#description").textContent = description;
  find("#file").textContent = name.toLowerCase().replaceAll(" ", "-") + ".astryx";
  find('[data-do="shuffle"]').hidden = book !== "dunes";
  names.forEach((k) => find('[data-do="' + k + '"]').classList.toggle("active", k === book));
  find("#links").innerHTML = files
    .map((file, i) => `<a href="#cell-${i}"><span class="ts">TS</span>${file}</a>`)
    .join("");
  find("#cells").innerHTML = cellMarkup();
  cells = Array.from(document.querySelectorAll<HTMLElement>("article"));
  inputs = cells.map((c) => c.querySelector("textarea")!);
  const code = specs.map((s) => expression(s));
  if (book === "dunes") code[0] = source(book, initial);
  config = defaults();
  if (!reset) {
    try {
      const stored = JSON.parse(read(book + ".config") ?? "null");
      if (stored) config = validate(stored.display, stored.cells, files.length);
      const values = JSON.parse(read(book) ?? "null");
      if (Array.isArray(values) && values.every((v) => typeof v === "string")) {
        if (book === "dunes" && values.length === 3) [code[0], code[1], code[4]] = values;
        else if (values.length === code.length) Object.assign(code, values);
      }
    } catch {
      toast("Opened default settings");
    }
  } else save(book + ".config", JSON.stringify(config));
  images = [];
  params = initial;
  code.forEach((line, i) => setSource(i, line));
  bind();
  display(true);
  run();
  record();
  root.classList.remove("open");
  window.scrollTo({ top: 0, behavior: "instant" });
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
function bind() {
  // Keep the rendered controls, source and Config in sync without remounting the output.
  cells.forEach((cell, i) => {
    cell.querySelector(".out")!.addEventListener("input", (event) => {
      const slider = event.target;
      if (
        !(slider instanceof HTMLInputElement) ||
        slider.type !== "range" ||
        cell.classList.contains("stale")
      )
        return;
      setSource(i, expression(examples[current][i], slider.valueAsNumber));
      record();
    });
  });
  inputs.forEach((input, i) => {
    input.oninput = () => {
      paint(input);
      record();
      for (const index of affected(i)) {
        cells[index].classList.add("stale");
        cells[index].querySelector(".timing")!.textContent = "Edited";
      }
    };
    input.onscroll = () => {
      input.previousElementSibling!.scrollLeft = input.scrollLeft;
    };
  });
}
root.onclick = (e) => {
  const target = e.target as HTMLElement;
  if (target.closest("nav a")) root.classList.remove("open");
  const btn = target.closest<HTMLButtonElement>("button");
  if (!btn) return;
  const i = Number(btn.closest("article")?.dataset.index ?? 0);
  const action = btn.dataset.do!;
  if (names.includes(action as Study)) {
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.set("book", action);
    history.replaceState(null, "", url);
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
      settings();
      break;
    case "override":
      settings(i);
      break;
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
      download(find<HTMLCanvasElement>("#out-4 canvas"), "sheet");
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
  if (document.querySelector("dialog[open]")) return;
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
const selectedBook = new URL(location.href).searchParams.get("book") as Study;
openBook(names.includes(selectedBook) ? selectedBook : "dunes");
