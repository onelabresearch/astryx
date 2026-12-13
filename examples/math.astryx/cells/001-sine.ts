// Try Math.cos(k * x) instead.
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
drawWave()
