const pi = Math.PI;
type Plot = "sine" | "tangent" | "rose";

export function graph(out: HTMLElement, kind: Plot, value: number) {
  const [label, min, max, step] = {
    sine: ["Frequency", 1, 6, 1],
    tangent: ["Point x", -2, 2, 0.05],
    rose: ["Petal factor", 1, 10, 1],
  }[kind];
  out.innerHTML = `<div class="equation"><strong></strong><output></output></div>
  <svg role="img" aria-label="${kind} plot" class="plot"></svg>
  <label class="control">${label}<input type="range" min="${min}" max="${max}" step="${step}" value="${value}"><b></b></label>`;
  const slider = out.querySelector("input")!;
  const svg = out.querySelector("svg")!;
  function draw() {
    const k = slider.valueAsNumber;
    const w = Math.max(160, svg.clientWidth),
      h = svg.clientHeight || 260;
    const rose = kind === "rose",
      sine = kind === "sine";
    const sx = rose ? Math.min(w, h) * 0.43 : (w - 36) / (sine ? 4 * pi : 6);
    const sy = rose ? sx : (h - 28) / (sine ? 3 : 6);
    const X = (x: number) => w / 2 + x * sx;
    const Y = (y: number) => (sine || rose ? h / 2 : h - 38) - y * sy;
    const line = (x: number, y: number, a: number, b: number, cls = "") =>
      `<line class="${cls}" x1="${x}" y1="${y}" x2="${a}" y2="${b}"/>`;
    let grid = "";
    for (let n = -6; n <= 6; n++) {
      const x = X(n * (sine ? pi : rose ? 0.5 : 1)),
        y = Y(n * (rose || sine ? 0.5 : 1));
      grid += line(x, 0, x, h) + line(0, y, w, y);
      if (!rose && x > 10 && x < w - 10 && n !== 0) {
        grid += `<text x="${x}" y="${Y(0) + 18}">${sine ? (n === -1 ? "−" : n === 1 ? "" : n) + "π" : n}</text>`;
      }
    }
    grid += line(X(0), 0, X(0), h, "axis") + line(0, Y(0), w, Y(0), "axis");
    let d = "";
    for (let i = 0; i <= 1000; i++) {
      const t = i / 1000;
      const a = 2 * pi * t,
        r = Math.cos(k * a);
      const x = rose ? r * Math.cos(a) : (t - 0.5) * (sine ? 4 * pi : 6);
      const y = rose ? r * Math.sin(a) : sine ? Math.sin(k * x) : x * x;
      d += (i ? "L" : "M") + X(x).toFixed(2) + " " + Y(y).toFixed(2);
    }
    const tangent =
      kind === "tangent"
        ? line(X(-3), Y(-6 * k - k * k), X(3), Y(6 * k - k * k), "slope") +
          `<circle cx="${X(k)}" cy="${Y(k * k)}" r="5"/>`
        : "";
    svg.innerHTML = grid + `<path d="${d}" class="${kind}"/>` + tangent;
    out.querySelector("strong")!.textContent = sine
      ? `y = sin(${k === 1 ? "" : k}x)`
      : rose
        ? `r = cos(${k === 1 ? "" : k}θ)`
        : "y = x²";
    out.querySelector("output")!.value = sine
      ? `Period ${k === 1 ? "2π" : k === 2 ? "π" : "2π / " + k}`
      : rose
        ? k === 1
          ? "1 petal"
          : `${k % 2 ? k : k * 2} petals`
        : `Slope ${+(2 * k).toFixed(2)}`;
    out.querySelector("b")!.textContent = String(k);
  }
  slider.oninput = draw;
  draw();
  const observer = new ResizeObserver(draw);
  observer.observe(svg);
  return () => observer.disconnect();
}
