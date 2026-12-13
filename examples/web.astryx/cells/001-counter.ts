// Change the step or add another button.
class ClickCounter extends HTMLElement {
  connectedCallback() {
    let count = params.start
    const step = 1
    this.innerHTML = [
      "<button>−</button>",
      "<output></output>",
      "<button>+</button>"
    ].join("")
    const [minus, label, plus] = this.children
    const update = () => {
      label.textContent = String(count)
    }

    minus.onclick = () => { count -= step; update() }
    plus.onclick = () => { count += step; update() }
    update()
  }
}
customElements.define("click-counter", ClickCounter)
const el = document.createElement("click-counter")
display(el)
