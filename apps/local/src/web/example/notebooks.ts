import type { Controls } from "./config";
export type Study = "dunes" | "math" | "web";
type Notebook = {
  title: string;
  description: string;
  params: Controls;
  cells: Record<string, string>;
};
export const books: Record<Study, Notebook> = {
  dunes: {
    title: "Dune studies",
    description: "Edit the ridge equation, then run the cell to redraw the three prints.",
    params: { seed: 42, layers: 6, grain: 0.18 },
    cells: {
      "landscape.ts": `// Try changing 6 to 12.
function ridge(x: number, p: number) {
  const swell = .032 * Math.sin(6 * x + p)
  const rip = .015 * Math.cos(9 * x + p)
  return swell + rip
}

const lights = ["Dawn", "Dusk", "Midnight"]
const series = lights.map((light, i) =>
  renderScene(params, light, i, ridge)
)
gallery(series)`,
      "palette.ts": `// Sample six points down each image.
const count = 6
for (const { pixels, name } of series) {
  const row = document.createElement("div")
  row.className = "colors"
  for (let i = 0; i < count; i++) {
    const y = Math.floor((i + 0.5) * pixels.height / count)
    const offset = (y * pixels.width + 380) * 4
    const rgb = pixels.data.slice(offset, offset + 3)
    const hex = Array.from(rgb, c => c.toString(16).padStart(2, "0"))
    const chip = document.createElement("button")
    chip.title = "#" + hex.join("")
    chip.style.background = chip.title
    chip.onclick = () => display(chip.title)
    row.append(chip)
  }
  output.append(name, row)
}`,
      "compare.ts": `// Change the indices to compare different exposures.
const left = canvasFor(series[0])
const right = canvasFor(series[2])
const panel = document.createElement("div")
panel.className = "compare"
panel.append(left, right)
output.append(panel)

const split = slider("Split", 0, 100, 50)
function reveal() {
  panel.style.setProperty("--split", split.value + "%")
}
split.oninput = reveal
reveal()`,
      "contrast.ts": `// Convert RGB to luminance, then stretch the midtones.
const contrast = 1.2
const prints = series.map(({ pixels, name }) => {
  const p = pixels.data
  for (let i = 0; i < p.length; i += 4) {
    const y = 0.2126 * p[i] + 0.7152 * p[i+1] + 0.0722 * p[i+2]
    const gray = 128 + (y - 128) * contrast
    p[i] = p[i+1] = p[i+2] = gray
  }
  return { name, pixels }
})
gallery(prints)`,
      "contact-sheet.ts": `// Swap series for prints to export a monochrome sheet.
const images = series.map(canvasFor)
const gap = 12
const sheet = document.createElement("canvas")
const stride = images[0].width + gap
sheet.width = images.length * stride - gap
sheet.height = images[0].height
const ctx = sheet.getContext("2d")
ctx.fillStyle = "#ffffff"
ctx.fillRect(0, 0, sheet.width, sheet.height)
images.forEach((image, i) => ctx.drawImage(image, i * stride, 0))
display(sheet)
downloadButton(sheet)`,
    },
  },
  math: {
    title: "Math playground",
    description: "Change the equations or sample count. Run a cell with Shift + Enter.",
    params: { frequency: 2, point: 1, factor: 5 },
    cells: {
      "sine.ts": `// Try Math.cos(k * x) instead.
const xs = Array.from({ length: 601 },
  (_, i) => i / 50 - 6
)
const chart = plot({ range: [-6, 6] })
const frequency = slider(
  "Frequency", 1, 6, params.frequency
)

function drawWave() {
  const k = frequency.valueAsNumber
  const wave = (x: number) => Math.sin(k*x)
  chart.clear()
  const points = xs.map(x => [x, wave(x)])
  chart.line(points, "#315eef")
}
frequency.oninput = drawWave
drawWave()`,
      "tangent.ts": `// Reuse xs from the first cell. Try replacing x² with x³.
const f = (x: number) => x ** 2
const h = 0.0001
const slope = (x: number) => (f(x + h) - f(x - h)) / (2 * h)
const curve = plot({ range: [-3, 3], yMin: -1, yMax: 5 })
const point = slider("Point x", -2, 2, params.point, 0.05)

function drawTangent() {
  const a = point.valueAsNumber
  const line = (x: number) => f(a) + slope(a) * (x - a)
  curve.clear()
  curve.line(xs.map(x => [x, f(x)]))
  curve.line(xs.map(x => [x, line(x)]), "#ef8141")
}
point.oninput = drawTangent
drawTangent()`,
      "rose.ts": `// Polar coordinates. Even factors double the petal count.
const rose = plot({ range: [-1.1, 1.1], square: true })
const petals = slider("Petal factor", 1, 10, params.factor)

function drawRose() {
  const points = []
  for (let i = 0; i <= 1200; i++) {
    const t = i * 2 * Math.PI / 1200
    const r = Math.cos(petals.valueAsNumber * t)
    points.push([r * Math.cos(t), r * Math.sin(t)])
  }
  rose.clear()
  rose.line(points, "#009875")
}
petals.oninput = drawRose
drawRose()`,
    },
  },
  web: {
    title: "Web components",
    description: "Edit the element, event handlers and sound directly in the cells below.",
    params: { start: 8, tempo: 108 },
    cells: {
      "counter.ts": `// Change the step or add another button.
class ClickCounter extends HTMLElement {
  connectedCallback() {
    let count = params.start
    const step = 1
    this.innerHTML = [
      "<button>−</button>",
      "<output></output>",
      "<button>+</button>"
    ].join("")
    const [minus, label, plus] = this.children
    const update = () => {
      label.textContent = String(count)
    }

    minus.onclick = () => { count -= step; update() }
    plus.onclick = () => { count += step; update() }
    update()
  }
}
customElements.define("click-counter", ClickCounter)
const el = document.createElement("click-counter")
display(el)`,
      "notes.ts": `// Each x is a note. Each dot is a rest.
const notes = [440, 392, 329.63, 293.66, 261.63]
const pattern = [
  "..x...x.",
  "...x...x",
  ".x...x..",
  "....x.x.",
  "x..x.x..",
]

const total = pattern.join("").split("x").length - 1
console.log(total + " notes across " + pattern[0].length + " steps")`,
      "sequencer.ts": `// The grid uses notes and pattern from the previous cell.
const tempo = slider("Tempo", 50, 200, params.tempo)
const play = document.createElement("button")
const grid = document.createElement("div")
grid.className = "pads"
play.textContent = "Play"
output.append(grid, play)

const steps = pattern[0].length
grid.style.gridTemplateColumns = "repeat(" + steps + ", 1fr)"
for (const beat of pattern.join("")) {
  const pad = document.createElement("button")
  pad.ariaPressed = String(beat === "x")
  pad.onclick = () => {
    pad.ariaPressed = String(pad.ariaPressed !== "true")
  }
  grid.append(pad)
}

let timer, audio, column = 0
function tick() {
  Array.from(grid.children).forEach((pad, i) => {
    const active = i % steps === column
    pad.classList.toggle("now", active)
    if (active && pad.ariaPressed === "true") {
      const hz = notes[Math.floor(i / steps)]
      tone(audio, hz, "sine")
    }
  })
  column = (column + 1) % steps
  timer = setTimeout(tick, 30000 / tempo.valueAsNumber)
}

play.onclick = () => {
  if (timer) {
    clearTimeout(timer)
    timer = undefined
    audio.close()
    grid.querySelectorAll(".now").forEach(p => p.classList.remove("now"))
    play.textContent = "Play"
  } else {
    audio = new AudioContext()
    play.textContent = "Stop"
    tick()
  }
}`,
    },
  },
};
