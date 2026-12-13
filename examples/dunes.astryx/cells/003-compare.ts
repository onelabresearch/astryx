// Change the indices to compare different exposures.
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
reveal()
