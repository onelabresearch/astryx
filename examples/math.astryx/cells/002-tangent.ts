// Reuse xs from the first cell. Try replacing x² with x³.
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
drawTangent()
