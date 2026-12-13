// Polar coordinates. Even factors double the petal count.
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
drawRose()
