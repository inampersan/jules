// Gallery placeholder for the money-flow component: inflow / outflow / net
// bars whose value transitions are tweened through proxy objects.
//
// Mirrors the final app money-flow animation:
// - 300ms cubicOut update tween (written as `out(3)` below)
// - leading-edge coalescing gate with a 300ms window: the first update tweens
//   at once, updates inside the window only replace the newest target, and one
//   trailing tween runs to that newest target when the window closes
// - stable datum ids (inflow / outflow / net) so bars match across ticks
// - prefers-reduced-motion -> duration 0, tracked by a live matchMedia listener
//
// App constants: UPDATE_TWEEN_MS = 300 (cubicOut), COALESCE_WINDOW_MS = 300.
// The tween duration stays the literal 300 in animate() so the editor can save
// it; the window constant drives the gate timer.
//
// Superseded tweens are still cancelled before a new one starts.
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

// Stable datum ids: bars are matched by these, never by DOM index.
const DATUM_IDS = ROWS.map((row) => row.key);

// Deterministic sample values, in ₹ lakh. net = inflow - outflow.
const VALUE_SETS = [
  { inflow: 82, outflow: 54, net: 28 },
  { inflow: 63, outflow: 77, net: -14 },
  { inflow: 91, outflow: 38, net: 53 },
];

const UPDATE_TWEEN_MS = 300;
const COALESCE_WINDOW_MS = UPDATE_TWEEN_MS;
const SCALE_MAX = 100;
const TRACK_X = 64;
const TRACK_W = 180;

export function mountMoneyFlow(container) {
  container.replaceChildren();

  const figure = document.createElement("figure");
  figure.className = "money-flow";
  figure.dataset.animation = "money-flow";
  figure.dataset.updateTweenMs = String(UPDATE_TWEEN_MS);
  figure.dataset.coalesceWindowMs = String(COALESCE_WINDOW_MS);

  const svgEl = el("svg", {
    class: "money-flow-chart",
    viewBox: "0 0 320 112",
    width: 320,
    height: 112,
    role: "img",
    "aria-label": "Money flow bars: inflow, outflow and net",
  });

  // datum id -> its DOM parts, so a tick updates the same bar it updated before.
  const datum = new Map();

  for (const row of ROWS) {
    const group = el("g", { "data-datum-id": row.key });

    const label = el("text", { class: "mf-label", x: 4, y: row.y + 11 });
    label.textContent = row.label;
    group.appendChild(label);

    group.appendChild(el("rect", { class: "mf-track", x: TRACK_X, y: row.y, width: TRACK_W, height: 10, rx: 2 }));

    const fill = el("rect", { class: "mf-fill", x: TRACK_X, y: row.y, width: 0, height: 10, rx: 2, fill: row.ink });
    fill.dataset.value = "0.00";
    group.appendChild(fill);

    const value = el("text", { class: "mf-value", x: 318, y: row.y + 11, "text-anchor": "end" });
    value.textContent = "0.0 L";
    group.appendChild(value);

    svgEl.appendChild(group);
    datum.set(row.key, { row, fill, value });
  }

  figure.appendChild(svgEl);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "mf-next";
  button.textContent = "Next values";
  figure.appendChild(button);

  container.appendChild(figure);

  // ---- reduced motion: live matchMedia listener ----------------------------
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  const syncReducedMotion = () => {
    figure.dataset.reducedMotion = String(reducedMotion);
  };
  syncReducedMotion();
  motionQuery.addEventListener("change", (event) => {
    reducedMotion = event.matches;
    syncReducedMotion();
  });

  // ---- drawn state, keyed by stable datum id ------------------------------
  const current = new Map(DATUM_IDS.map((id) => [id, 0]));

  function barWidth(value) {
    return (Math.max(0, Math.min(SCALE_MAX, Math.abs(value))) / SCALE_MAX) * TRACK_W;
  }

  function paintBars() {
    for (const id of ["inflow", "outflow"]) {
      const part = datum.get(id);
      const value = current.get(id);
      part.fill.setAttribute("width", barWidth(value).toFixed(2));
      part.fill.dataset.value = value.toFixed(2);
      part.value.textContent = `${value.toFixed(1)} L`;
    }
  }

  function paintNet() {
    const part = datum.get("net");
    const value = current.get("net");
    part.fill.setAttribute("width", barWidth(value).toFixed(2));
    part.fill.setAttribute("fill", value < 0 ? "#FB7185" : "#7DD3FC");
    part.fill.dataset.value = value.toFixed(2);
    part.value.textContent = `${value < 0 ? "-" : ""}${Math.abs(value).toFixed(1)} L`;
  }

  // ---- proxy objects: the animated value draws on every assignment ---------
  let barsProgress = 0;
  let barsFrom = new Map();
  let barsTo = new Map();

  const barsProxy = {
    get value() {
      return barsProgress;
    },
    set value(progress) {
      barsProgress = progress;
      for (const id of ["inflow", "outflow"]) {
        const from = barsFrom.get(id);
        const to = barsTo.get(id);
        // Land exactly on the target at the end, not on a rounded lerp.
        current.set(id, progress >= 1 ? to : from + (to - from) * progress);
      }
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
      current.set("net", progress >= 1 ? netTo : netFrom + (netTo - netFrom) * progress);
      paintNet();
    },
  };

  let barsAnimation;
  let netAnimation;
  let barsRuns = 0;
  let netRuns = 0;
  let step = 0;
  let gateTimer = 0;
  let pendingStep = null;

  // One leading tween per animation id; a newer transition cancels it.
  function startTransition(stepIndex) {
    const next = VALUE_SETS[stepIndex];

    barsFrom = new Map([["inflow", current.get("inflow")], ["outflow", current.get("outflow")]]);
    barsTo = new Map([["inflow", next.inflow], ["outflow", next.outflow]]);
    netFrom = current.get("net");
    netTo = next.net;

    barsAnimation?.cancel();
    netAnimation?.cancel();
    barsProgress = 0;
    netProgress = 0;

    barsAnimation = animate(barsProxy, {
      id: "money flow bars",
      value: [0, 1],
      duration: 300, // UPDATE_TWEEN_MS, cubicOut
      ease: "out(3)",
    });

    netAnimation = animate(netProxy, {
      id: "money flow net",
      value: [0, 1],
      duration: 300, // UPDATE_TWEEN_MS, cubicOut
      ease: "out(3)",
    });

    // Reduced motion: keep the call (and its editor row) but play it at once.
    if (reducedMotion) {
      barsAnimation.stretch(0);
      netAnimation.stretch(0);
    }

    barsRuns += 1;
    netRuns += 1;
    figure.dataset.targetStep = String(stepIndex);
    figure.dataset.barsRuns = String(barsRuns);
    figure.dataset.netRuns = String(netRuns);
  }

  // ---- leading-edge coalescing gate ---------------------------------------
  // First update: tween now, open one 300ms window. Updates inside the window
  // only replace the newest target. When the window closes, one trailing tween
  // runs to that newest target.
  function requestTransition(stepIndex) {
    figure.dataset.requestedStep = String(stepIndex);

    if (gateTimer) {
      pendingStep = stepIndex;
      figure.dataset.pendingStep = String(stepIndex);
      return;
    }

    startTransition(stepIndex);
    figure.dataset.gate = "open";
    gateTimer = window.setTimeout(() => {
      gateTimer = 0;
      figure.dataset.gate = "closed";
      if (pendingStep == null) return;
      const queued = pendingStep;
      pendingStep = null;
      figure.dataset.pendingStep = "";
      startTransition(queued);
    }, COALESCE_WINDOW_MS);
  }

  button.addEventListener("click", () => {
    step = (step + 1) % VALUE_SETS.length;
    requestTransition(step);
  });

  requestTransition(0);
}
