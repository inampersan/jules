// Gallery placeholder for the money-flow component: inflow / outflow / net
// bars whose value transitions are tweened through proxy objects. The proxies
// expose `value` as an accessor, so the editor can seek and edit the animation
// and the drawing still follows every write. Superseded tweens are cancelled
// before a new transition starts.
import { animate } from "animejs";

const NS = "http://www.w3.org/2000/svg";

const el = (name, attrs = {}) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
};

const ROWS = [
  { key: "inflow", label: "Inflow", y: 16, ink: "#5EEAD4" },
  { key: "outflow", label: "Outflow", y: 52, ink: "#FB7185" },
  { key: "net", label: "Net", y: 88, ink: "#7DD3FC" },
];

// Deterministic sample values, in ₹ lakh. net = inflow - outflow.
const VALUE_SETS = [
  { inflow: 82, outflow: 54, net: 28 },
  { inflow: 63, outflow: 77, net: -14 },
  { inflow: 91, outflow: 38, net: 53 },
];

const SCALE_MAX = 100;
const TRACK_X = 64;
const TRACK_W = 180;

export function mountMoneyFlow(container) {
  container.replaceChildren();

  const figure = document.createElement("figure");
  figure.className = "money-flow";
  figure.dataset.animation = "money-flow";

  const svgEl = el("svg", {
    class: "money-flow-chart",
    viewBox: "0 0 320 112",
    width: 320,
    height: 112,
    role: "img",
    "aria-label": "Money flow bars: inflow, outflow and net",
  });

  const fills = {};
  const valueLabels = {};

  for (const row of ROWS) {
    const label = el("text", { class: "mf-label", x: 4, y: row.y + 11 });
    label.textContent = row.label;
    svgEl.appendChild(label);

    svgEl.appendChild(el("rect", { class: "mf-track", x: TRACK_X, y: row.y, width: TRACK_W, height: 10, rx: 2 }));
    const fill = el("rect", { class: "mf-fill", "data-mf-bar": row.key, x: TRACK_X, y: row.y, width: 0, height: 10, rx: 2, fill: row.ink });
    svgEl.appendChild(fill);
    fills[row.key] = fill;

    const value = el("text", { class: "mf-value", x: 318, y: row.y + 11, "text-anchor": "end" });
    value.textContent = "0.0 L";
    svgEl.appendChild(value);
    valueLabels[row.key] = value;
  }

  figure.appendChild(svgEl);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "mf-next";
  button.textContent = "Next values";
  figure.appendChild(button);

  container.appendChild(figure);

  // ---- drawn state ---------------------------------------------------------
  const current = { inflow: 0, outflow: 0, net: 0 };

  function barWidth(value) {
    return (Math.max(0, Math.min(SCALE_MAX, Math.abs(value))) / SCALE_MAX) * TRACK_W;
  }

  function paintBars() {
    fills.inflow.setAttribute("width", barWidth(current.inflow).toFixed(2));
    fills.outflow.setAttribute("width", barWidth(current.outflow).toFixed(2));
    valueLabels.inflow.textContent = `${current.inflow.toFixed(1)} L`;
    valueLabels.outflow.textContent = `${current.outflow.toFixed(1)} L`;
  }

  function paintNet() {
    fills.net.setAttribute("width", barWidth(current.net).toFixed(2));
    fills.net.setAttribute("fill", current.net < 0 ? "#FB7185" : "#7DD3FC");
    valueLabels.net.textContent = `${current.net < 0 ? "-" : ""}${Math.abs(current.net).toFixed(1)} L`;
  }

  // ---- proxy objects: the animated value draws on every assignment ---------
  let barsProgress = 0;
  let barsFrom = { inflow: 0, outflow: 0 };
  let barsTo = { inflow: 0, outflow: 0 };

  const barsProxy = {
    get value() {
      return barsProgress;
    },
    set value(progress) {
      barsProgress = progress;
      current.inflow = barsFrom.inflow + (barsTo.inflow - barsFrom.inflow) * progress;
      current.outflow = barsFrom.outflow + (barsTo.outflow - barsFrom.outflow) * progress;
      paintBars();
    },
  };

  let netProgress = 0;
  let netFrom = 0;
  let netTo = 0;

  const netProxy = {
    get value() {
      return netProgress;
    },
    set value(progress) {
      netProgress = progress;
      current.net = netFrom + (netTo - netFrom) * progress;
      paintNet();
    },
  };

  let barsAnimation;
  let netAnimation;
  let step = 0;

  function transitionTo(next) {
    barsFrom = { inflow: current.inflow, outflow: current.outflow };
    barsTo = { inflow: next.inflow, outflow: next.outflow };
    netFrom = current.net;
    netTo = next.net;

    barsAnimation?.cancel();
    netAnimation?.cancel();
    barsProgress = 0;
    netProgress = 0;

    barsAnimation = animate(barsProxy, {
      id: "money flow bars",
      value: [0, 1],
      duration: 700,
      ease: "out(3)",
    });

    netAnimation = animate(netProxy, {
      id: "money flow net",
      value: [0, 1],
      duration: 900,
      ease: "out(3)",
    });
  }

  button.addEventListener("click", () => {
    step = (step + 1) % VALUE_SETS.length;
    transitionTo(VALUE_SETS[step]);
  });

  transitionTo(VALUE_SETS[0]);
}
