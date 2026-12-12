// Native custom elements. Each instance owns its DOM and playback lifecycle.
class StepGrid extends HTMLElement {
  private timer?: number;
  private audio?: AudioContext;
  connectedCallback() {
    const tempo = Number(this.getAttribute("tempo"));
    const pattern = ["..x...x.", "...x...x", ".x...x..", "....x.x.", "x..x.x.."];
    const notes = ["A", "G", "E", "D", "C"];
    this.innerHTML = `<div class="transport"><button class="start">Play</button>
      <label>Tempo <input type="range" min="50" max="200" value="${tempo}"><output>${tempo} BPM</output></label>
      <button class="clear">Clear</button></div>
      <div class="pads">${pattern
        .map(
          (row, i) =>
            `<span>${notes[i]}</span>` +
            [...row]
              .map(
                (v, j) =>
                  `<button aria-label="${notes[i]} step ${j + 1}" aria-pressed="${v === "x"}"></button>`,
              )
              .join(""),
        )
        .join("")}</div>
      <div class="readout"><span>Tap a step to toggle a note</span><output></output></div>`;
    const pads = [...this.querySelectorAll<HTMLButtonElement>(".pads button")];
    const start = this.querySelector<HTMLButtonElement>(".start")!;
    const slider = this.querySelector("input")!;
    const update = () => {
      this.querySelector<HTMLOutputElement>(".readout output")!.value =
        pads.filter((p) => p.ariaPressed === "true").length + " notes";
    };
    update();
    pads.forEach(
      (p) =>
        (p.onclick = () => {
          p.ariaPressed = String(p.ariaPressed !== "true");
          update();
        }),
    );
    this.querySelector<HTMLButtonElement>(".clear")!.onclick = () => {
      pads.forEach((p) => (p.ariaPressed = "false"));
      update();
    };
    slider.oninput = () => {
      this.querySelector("output")!.value = slider.value + " BPM";
    };
    let col = 0;
    const tick = () => {
      pads.forEach((pad, i) => {
        const active = i % 8 === col;
        pad.classList.toggle("now", active);
        if (!active || pad.ariaPressed !== "true" || !this.audio) return;
        const ctx = this.audio,
          time = ctx.currentTime;
        const osc = ctx.createOscillator(),
          gain = ctx.createGain();
        osc.frequency.value = [440, 392, 329.63, 293.66, 261.63][Math.floor(i / 8)];
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.085, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.29);
        osc.connect(gain).connect(ctx.destination);
        osc.start(time);
        osc.stop(time + 0.3);
      });
      col = (col + 1) % 8;
      this.timer = window.setTimeout(tick, 30000 / slider.valueAsNumber);
    };
    start.onclick = () => {
      if (this.timer !== undefined) {
        this.stop();
        pads.forEach((p) => p.classList.remove("now"));
        start.classList.remove("playing");
        start.textContent = "Play";
        col = 0;
      } else {
        try {
          this.audio = new AudioContext();
          void this.audio.resume();
        } catch {
          this.querySelector(".readout span")!.textContent = "Audio unavailable";
        }
        start.classList.add("playing");
        start.textContent = "Stop";
        tick();
      }
    };
  }
  private stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    void this.audio?.close();
    this.audio = undefined;
  }
  disconnectedCallback() {
    this.stop();
  }
}
class StepCounter extends HTMLElement {
  connectedCallback() {
    const initial = Number(this.getAttribute("start"));
    let count = initial;
    this.innerHTML =
      '<div class="count"><button aria-label="Decrease">−</button><output></output><button aria-label="Increase">+</button></div><div class="meter">' +
      "<i></i>".repeat(24) +
      '</div><div class="readout"><span>Range 0 – 24</span><button>Reset</button></div>';
    const [minus, plus, reset] = this.querySelectorAll("button");
    const update = () => {
      this.querySelector("output")!.value = String(count);
      minus.disabled = count === 0;
      plus.disabled = count === 24;
      this.querySelectorAll("i").forEach((bar, i) => bar.classList.toggle("lit", i < count));
    };
    minus.onclick = () => {
      count--;
      update();
    };
    plus.onclick = () => {
      count++;
      update();
    };
    reset.onclick = () => {
      count = initial;
      update();
    };
    update();
  }
}
customElements.define("step-grid", StepGrid);
customElements.define("step-counter", StepCounter);

export function mount(
  out: HTMLElement,
  tag: "step-grid" | "step-counter",
  key: string,
  value: number,
) {
  const node = document.createElement(tag);
  node.setAttribute(key, String(value));
  out.replaceChildren(node);
}
