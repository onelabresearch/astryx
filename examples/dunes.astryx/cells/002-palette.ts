// Sample six points down each image.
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
}
