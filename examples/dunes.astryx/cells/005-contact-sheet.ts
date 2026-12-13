// Swap series for prints to export a monochrome sheet.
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
downloadButton(sheet)
