// Each x is a note. Each dot is a rest.
const notes = [440, 392, 329.63, 293.66, 261.63]
const pattern = [
  "..x...x.",
  "...x...x",
  ".x...x..",
  "....x.x.",
  "x..x.x..",
]

const total = pattern.join("").split("x").length - 1
console.log(total + " notes across " + pattern[0].length + " steps")
