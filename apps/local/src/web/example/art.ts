// Deterministic print studies. One seed controls the terrain across all three exposures.
export const light = {
  Dawn: ["#d86d48", "#ffce94", "#fff2bf", "#fa9e56", "#e36733", "#a73118", "#491a1b", "#1d111b"],
  Dusk: ["#685586", "#ffac94", "#ffdda4", "#ec8481", "#bf5673", "#673365", "#372450", "#191331"],
  Midnight: [
    "#071537",
    "#548bbb",
    "#ecf9ff",
    "#72a1c0",
    "#3d6998",
    "#23437a",
    "#102753",
    "#050e2c",
  ],
  Mist: ["#729f9e", "#fae6bd", "#fff6db", "#92c9b9", "#639d99", "#30686b", "#17464f", "#072430"],
  Ember: ["#74232c", "#ff9554", "#ffdf92", "#ff7f41", "#db4225", "#8d2026", "#481429", "#200e19"],
};
export type Light = keyof typeof light;
export type Study = "dunes" | "peaks" | "waves";
export type Parameters = { seed: number; layers: number; grain: number; light: Light[] };
type RGB = number[];
function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function mix(a: RGB, b: RGB, weight: number) {
  return a.map((v, i) => v + (b[i] - v) * weight);
}
function generator(seed: number) {
  let value = seed;
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function renderScene(kind: Study, params: Parameters, time: Light, index: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 880;
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d")!;
  const colors = light[time];
  const palette = colors.map(rgb);
  const random = generator(params.seed * 110351 + index * 901 + 317);
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.61);
  sky.addColorStop(0, colors[0]);
  sky.addColorStop(1, colors[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  const night = time === "Midnight";
  if (night || time === "Dusk") {
    for (let i = 0; i < (night ? 520 : 110); i++) {
      const r = 0.45 + random() ** 7 * 2.4;
      ctx.fillStyle = "rgba(255,255,255," + random() * (night ? 0.98 : 0.55) + ")";
      ctx.beginPath();
      ctx.arc(random() * width, random() * height * 0.47, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const sunX = [0.63, 0.34, 0.68][index] * width;
  const sunY = [0.308, 0.36, 0.22][index] * height;
  const radius = (night ? 0.055 : index === 0 ? 0.105 : 0.074) * width;
  const halo = ctx.createRadialGradient(sunX, sunY, radius, sunX, sunY, radius * 3.3);
  halo.addColorStop(0, colors[2] + "42");
  halo.addColorStop(1, colors[2] + "00");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = colors[2];
  ctx.beginPath();
  ctx.arc(sunX, sunY, radius, 0, Math.PI * 2);
  ctx.fill();

  const pixels = ctx.getImageData(0, 0, width, height);
  const data = pixels.data;
  const noise = Array.from({ length: 4096 }, () => random() - 0.5);
  function rough(x: number) {
    const n = Math.floor(x);
    return noise[n % 4096] * (1 - x + n) + noise[(n + 1) % 4096] * (x - n);
  }
  // Draw front to back so even twelve layers shade each visible pixel just once.
  const peaks = Array.from({ length: params.layers }, () => [random(), random()]);
  const horizon = new Int32Array(width).fill(height);
  for (let layer = params.layers - 1; layer >= 0; layer--) {
    const depth = layer / (params.layers - 1);
    const base = 0.446 + depth * 0.489;
    const peak = (layer % 2 === index % 2 ? 0.17 : 0.61) + peaks[layer][0] * 0.24;
    const amplitude = 0.052 + depth * 0.115;
    const phase = peaks[layer][1] * 6.28;
    const flip = (layer + index) % 2 ? -1 : 1;
    const tint = depth * 3.95;
    const step = 3 + Math.floor(tint);
    const face = mix(palette[step], palette[step + 1], tint % 1);
    const shadow = mix(face, palette[7], 0.43 + depth * 0.34);
    const highlight = mix(face, palette[2], 0.08 + 0.12 * (1 - depth));
    for (let px = 0; px < width; px++) {
      const x = px / width;
      const dx = x - peak;
      let ridge =
        base -
        amplitude * Math.exp((-dx * dx) / (0.038 + depth * 0.038)) +
        0.032 * Math.sin(x * 6 + phase) +
        0.015 * Math.cos(x * 9 + phase);
      if (kind === "peaks") {
        ridge -= 0.055;
        for (let scale = 5; scale < 650; scale *= 2)
          ridge += (rough(450 * layer + x * scale) * 0.53) / scale;
      } else if (kind === "waves") {
        ridge = base + amplitude * 0.42 * Math.cos(8 * x + phase) + 0.02 * Math.sin(x * 14 + phase);
      } else if (depth < 0.38) {
        ridge += 0.006 * rough(x * 42 + layer * 80) + 0.012 * rough(x * 13 + layer * 31);
      }
      const start = Math.round(ridge * height);
      const end = horizon[px];
      if (start >= end) continue;
      horizon[px] = start;
      for (let py = start; py < end; py++) {
        const distance = (py - start) / height;
        const offset = (py * width + px) * 4;
        const slope = flip * dx + distance * (1.75 - depth * 0.4) + Math.sin(distance * 15) * 0.056;
        const shade =
          kind === "waves"
            ? 0.56 + 0.39 * Math.sin(distance * 27 + x * 2)
            : Math.min(1, Math.max(0, 0.5 - slope * 54));
        const edge = Math.exp(-distance * 13);
        const ripple =
          Math.sin(260 * distance + phase + px * 0.025) * edge * (kind === "waves" ? 7 : 1.4);
        for (let c = 0; c < 3; c++) {
          const lit = face[c] + (highlight[c] - face[c]) * edge;
          data[offset + c] = lit + shade * (shadow[c] - lit) + ripple;
        }
      }
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    const grain = (random() + random() - 1) * params.grain * 128;
    data[i] += grain;
    data[i + 1] += grain;
    data[i + 2] += grain;
  }
  ctx.putImageData(pixels, 0, 0);
  canvas.setAttribute("aria-label", time + " " + kind);
  return canvas;
}

export function swatches(canvas: HTMLCanvasElement, count: number) {
  const ctx = canvas.getContext("2d")!;
  return Array.from({ length: count }, (_, i) => {
    const y = Math.floor((0.07 + (0.86 * i) / (count - 1)) * canvas.height);
    const data = ctx.getImageData(380, y, 32, 16).data;
    return (
      "#" +
      [0, 1, 2]
        .map((channel) => {
          let sum = 0;
          for (let j = channel; j < data.length; j += 4) sum += data[j];
          return Math.round(sum / 512)
            .toString(16)
            .padStart(2, "0");
        })
        .join("")
    );
  });
}
