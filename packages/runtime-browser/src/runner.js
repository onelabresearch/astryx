// Evaluated only inside a fresh opaque-origin frame. The parent passes
// structured data through a private port, never source inside HTML markup.
const output = document.querySelector("#output");
const send = (type, value) => port.postMessage({ type, value });
let port;
window.addEventListener("message", (event) => {
  if (event.source !== parent || !event.ports[0] || port) return;
  port = event.ports[0];
  const { code, bindings, params, dark } = event.data;
  document.documentElement.classList.toggle("night", dark);
  port.onmessage = (e) => document.documentElement.classList.toggle("night", !!e.data.dark);
  const fail = (err) => send("error", err?.message || String(err));
  window.onerror = (message, file, line, col, error) => {
    fail(error || message);
    return true;
  };
  window.onunhandledrejection = (e) => {
    e.preventDefault();
    fail(e.reason);
  };
  new ResizeObserver(() =>
    send("height", Math.ceil(document.body.getBoundingClientRect().height)),
  ).observe(document.body);
  let iterations = 0;
  window.__tick = () => {
    if (++iterations > 12000000) throw Error("Loop limit reached. Reduce the iteration count.");
  };
  window.__scope = bindings;
  window.params = params;
  window.cell = (id) => {
    if (!Object.hasOwn(event.data.inputs, id)) throw Error("Missing input " + id);
    return event.data.inputs[id];
  };
  let result = null;
  const print = window.display;
  window.display = (value) => {
    if (value !== undefined) {
      try {
        result = structuredClone(value);
      } catch {
        result = null;
      }
    }
    print(value);
  };
  window.__finish = (values) => {
    const data = Object.create(null);
    for (const key of Object.keys(values)) {
      try {
        data[key] = structuredClone(values[key]);
      } catch {
        /* Local functions and DOM nodes stay here. */
      }
    }
    port.postMessage({ type: "done", value: data, result });
  };
  window.__result = (value) => {
    if (value !== undefined && !(value instanceof Node && value.isConnected)) display(value);
  };
  console.log = (...values) => values.forEach(print);
  const script = document.createElement("script");
  script.textContent = "(async()=>{\n" + code + "\n})().catch(err=>window.__fail(err))";
  window.__fail = fail;
  document.head.append(script);
});
function display(value) {
  if (value instanceof Node) {
    output.append(value);
    return;
  }
  const pre = document.createElement("pre");
  try {
    pre.textContent =
      typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? String(value));
  } catch {
    pre.textContent = String(value);
  }
  output.append(pre);
}
function canvasFor({ pixels }) {
  const c = document.createElement("canvas");
  c.width = pixels.width;
  c.height = pixels.height;
  c.getContext("2d").putImageData(pixels, 0, 0);
  return c;
}
function gallery(series) {
  const row = document.createElement("div");
  row.className = "gallery";
  for (const item of series) {
    const b = document.createElement("button"),
      label = document.createElement("span");
    const canvas = canvasFor(item);
    label.textContent = item.name;
    b.append(canvas, label);
    b.onclick = () => send("preview", { index: series.indexOf(item), images: series });
    row.append(b);
  }
  output.append(row);
}
function slider(name, min, max, value, step = 1) {
  const label = document.createElement("label");
  label.className = "control";
  const input = document.createElement("input"),
    readout = document.createElement("b");
  Object.assign(input, { type: "range", min, max, step, value });
  const refresh = () => (readout.textContent = input.value);
  input.addEventListener("input", refresh);
  refresh();
  label.append(name, input, readout);
  output.append(label);
  return input;
}
function plot(options = {}) {
  const { range = [-6, 6], height = 260, square = false } = options;
  const canvas = document.createElement("canvas");
  canvas.className = "chart";
  const ctx = canvas.getContext("2d");
  const curves = [];
  const w = () => Math.max(230, canvas.clientWidth);
  function draw() {
    const width = w();
    canvas.width = 2 * width;
    canvas.height = 2 * height;
    ctx.scale(2, 2);
    const sx = (square ? Math.min(width, height) : width - 30) / (range[1] - range[0]);
    const sy = square ? sx : (height - 32) / (options.yMax - options.yMin || 4);
    const X = (x) => width / 2 + (x - (range[0] + range[1]) / 2) * sx;
    const Y = (y) => height / 2 - (y - ((options.yMin + options.yMax) / 2 || 0)) * sy;
    const css = getComputedStyle(document.documentElement);
    const line = (a, b, c, d, color) => {
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
      ctx.strokeStyle = css.getPropertyValue(color);
      ctx.stroke();
    };
    ctx.font = "11px monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = css.getPropertyValue("--sub");
    for (let n = -20; n <= 20; n++) {
      line(X(n), 0, X(n), height, "--line");
      line(0, Y(n), width, Y(n), "--line");
      if (n && X(n) > 8 && X(n) < width - 8 && sx >= 22 && !square)
        ctx.fillText(n, X(n), Y(0) + 15);
    }
    line(0, Y(0), width, Y(0), "--muted");
    line(X(0), 0, X(0), height, "--muted");
    for (const { points, color } of curves) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.3;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (const [x, y] of points) ctx.lineTo(X(x), Y(y));
      ctx.stroke();
    }
  }
  canvas.style.height = height + "px";
  output.append(canvas);
  new ResizeObserver(draw).observe(canvas);
  new MutationObserver(draw).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return {
    clear() {
      curves.length = 0;
      draw();
    },
    line(points, color = "#3967f7") {
      curves.push({ points, color });
      draw();
    },
  };
}
function downloadButton(canvas) {
  const button = document.createElement("button");
  button.textContent = "Download PNG";
  button.onclick = () => canvas.toBlob((blob) => send("png", blob), "image/png");
  output.append(button);
}
function tone(audio, hz, shape) {
  const osc = audio.createOscillator(),
    gain = audio.createGain();
  const time = audio.currentTime;
  osc.type = shape;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(0.085, time + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.29);
  osc.connect(gain).connect(audio.destination);
  osc.start(time);
  osc.stop(time + 0.3);
}
