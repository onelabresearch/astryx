// The grid uses notes and pattern from the previous cell.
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
}
