// Convert RGB to luminance, then stretch the midtones.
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
gallery(prints)
