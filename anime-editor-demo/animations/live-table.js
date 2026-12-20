// Live positions table: a dense trading blotter whose numbers tween, whose
// changed cells flash and whose rows reorder by P&L on every tick.
//
// Three animations drive it, each through a proxy object:
//   "table values"  - one proxy, a per-cell map of from/to numbers. The setter
//                     writes the interpolated text (and crossfades the P&L ink)
//                     and lands exactly on the target at progress 1.
//   "table flashes" - one proxy alpha, a per-cell map of tint colours, fading
//                     out over 600ms after a change.
//   "table reorder" - FLIP: measure rows, reorder the DOM, invert with a
//                     translateY, then animate y back to 0 in one call.
import { animate } from "animejs";

// ---- palette (Alphashri VIZ inks) -----------------------------------------
const UP_INK = "#2FA36B";
const DOWN_INK = "#E5606A";
const FLAT_INK = "#9B9B9B";
const UP_RGB = [47, 163, 107];
const DOWN_RGB = [229, 96, 106];

// ---- timing ---------------------------------------------------------------
const VALUE_TWEEN_MS = 400;
const FLASH_MS = 600;
const AUTO_TICK_MS = 2000;
const BASE_DRIFT = 0.0025;
const SHOCK_DRIFT = 0.012;

// ---- seed positions -------------------------------------------------------
const SEED_ROWS = [
  { symbol: "RELIANCE", side: "BUY", qty: 12, entry: 2894.5, ltp: 2917.2 },
  { symbol: "TCS", side: "SELL", qty: 8, entry: 4126.0, ltp: 4098.4 },
  { symbol: "INFY", side: "BUY", qty: 15, entry: 1584.2, ltp: 1601.8 },
  { symbol: "HDFCBANK", side: "BUY", qty: 10, entry: 1712.4, ltp: 1698.9 },
  { symbol: "ICICIBANK", side: "SELL", qty: 9, entry: 1246.8, ltp: 1259.3 },
  { symbol: "SBIN", side: "BUY", qty: 20, entry: 842.6, ltp: 851.2 },
  { symbol: "TATAMOTORS", side: "SELL", qty: 14, entry: 968.5, ltp: 981.0 },
  { symbol: "BHARTIARTL", side: "BUY", qty: 18, entry: 1094.7, ltp: 1082.1 },
];

// ---- formatting -----------------------------------------------------------
const round2 = (value) => Math.round(value * 100) / 100;
const formatPrice = (value) => value.toFixed(2);
const formatRupees = (value) => `${value < 0 ? "-" : "+"}\u20b9${Math.abs(value).toFixed(2)}`;
const formatPercent = (value) => `${value < 0 ? "-" : "+"}${Math.abs(value).toFixed(2)}%`;
const inkFor = (value) => (value > 0 ? UP_INK : value < 0 ? DOWN_INK : FLAT_INK);

const hexToRgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const mixRgb = (from, to, progress) => [
  Math.round(from[0] + (to[0] - from[0]) * progress),
  Math.round(from[1] + (to[1] - from[1]) * progress),
  Math.round(from[2] + (to[2] - from[2]) * progress),
];

// Seeded PRNG so a reload replays the same ticks.
let randomSeed = 0x9e3779b9;
function random() {
  randomSeed = (randomSeed + 0x6d2b79f5) | 0;
  let t = Math.imul(randomSeed ^ (randomSeed >>> 15), 1 | randomSeed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const timeLabel = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function mountLiveTable(container) {
  container.replaceChildren();

  const figure = document.createElement("figure");
  figure.className = "live-table";
  figure.dataset.animation = "live-table";

  const scroller = document.createElement("div");
  scroller.className = "lt-scroll";

  const table = document.createElement("table");
  table.className = "lt-table";
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  const COLUMNS = [
    { key: "symbol", label: "Symbol" },
    { key: "side", label: "Side" },
    { key: "qty", label: "Qty" },
    { key: "entry", label: "Entry" },
    { key: "ltp", label: "LTP" },
    { key: "pnl", label: "P&L \u20b9" },
    { key: "pnlPct", label: "P&L %" },
  ];
  for (const column of COLUMNS) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = column.label;
    th.dataset.column = column.key;
    if (column.key === "pnl") {
      // Rows are always ordered by P&L, highest first.
      th.setAttribute("aria-sort", "descending");
      const sort = document.createElement("span");
      sort.className = "lt-sort";
      sort.setAttribute("aria-hidden", "true");
      sort.textContent = "\u2193";
      th.appendChild(sort);
    }
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  const tbody = document.createElement("tbody");
  table.append(thead, tbody);
  scroller.appendChild(table);
  figure.appendChild(scroller);

  // ---- one DOM row per symbol, kept in a Map and addressed by data-cell ----
  const rowEntries = new Map();

  const makeRow = (item) => {
    const row = document.createElement("tr");
    row.dataset.symbol = item.symbol;

    const symbolCell = document.createElement("td");
    symbolCell.className = "lt-symbol";
    symbolCell.dataset.cell = "symbol";
    symbolCell.textContent = item.symbol;

    const sideCell = document.createElement("td");
    sideCell.className = "lt-side";
    sideCell.dataset.cell = "side";
    const badge = document.createElement("span");
    badge.className = `lt-badge lt-badge-${item.side.toLowerCase()}`;
    badge.textContent = item.side;
    sideCell.appendChild(badge);

    const qtyCell = document.createElement("td");
    qtyCell.className = "lt-num";
    qtyCell.dataset.cell = "qty";
    qtyCell.textContent = String(item.qty);

    const entryCell = document.createElement("td");
    entryCell.className = "lt-num";
    entryCell.dataset.cell = "entry";
    entryCell.textContent = formatPrice(item.entry);

    const ltpCell = document.createElement("td");
    ltpCell.className = "lt-num";
    ltpCell.dataset.cell = "ltp";

    const pnlCell = document.createElement("td");
    pnlCell.className = "lt-num lt-ink";
    pnlCell.dataset.cell = "pnl";

    const pnlPctCell = document.createElement("td");
    pnlPctCell.className = "lt-num lt-ink";
    pnlPctCell.dataset.cell = "pnlPct";

    row.append(symbolCell, sideCell, qtyCell, entryCell, ltpCell, pnlCell, pnlPctCell);
    return { row, cells: { ltp: ltpCell, pnl: pnlCell, pnlPct: pnlPctCell } };
  };

  for (const item of SEED_ROWS) {
    const direction = item.side === "BUY" ? 1 : -1;
    const pnl = round2((item.ltp - item.entry) * item.qty * direction);
    const pnlPct = round2(((item.ltp - item.entry) / item.entry) * 100 * direction);
    const entry = {
      data: { ...item, pnl, pnlPct },
      ...makeRow(item),
    };
    rowEntries.set(item.symbol, entry);
    tbody.appendChild(entry.row);
  }

  // Displayed numbers/inks, so an interrupted tween continues from where it is.
  const displayed = new Map();
  const displayedInk = new Map();

  const writeCell = (entry, cell, value, format, inkValue) => {
    const el = entry.cells[cell];
    const key = `${entry.data.symbol}|${cell}`;
    el.textContent = format(value);
    displayed.set(key, value);
    if (inkValue !== undefined) {
      const ink = inkFor(inkValue);
      el.style.color = ink;
      displayedInk.set(key, hexToRgb(ink));
    }
  };

  const initialOrder = [...rowEntries.values()].sort(
    (a, b) => b.data.pnl - a.data.pnl || a.data.symbol.localeCompare(b.data.symbol),
  );
  for (const entry of initialOrder) {
    tbody.appendChild(entry.row);
    writeCell(entry, "ltp", entry.data.ltp, formatPrice);
    writeCell(entry, "pnl", entry.data.pnl, formatRupees, entry.data.pnl);
    writeCell(entry, "pnlPct", entry.data.pnlPct, formatPercent, entry.data.pnlPct);
  }

  // ---- reduced motion ------------------------------------------------------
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

  // ---- values proxy: per-cell from/to numbers, exact landing --------------
  let valuesProgress = 0;
  const cellTweens = new Map();

  const valuesProxy = {
    get progress() {
      return valuesProgress;
    },
    set progress(progress) {
      valuesProgress = progress;
      const done = progress >= 1;
      for (const [key, tween] of cellTweens) {
        const value = done ? tween.to : tween.from + (tween.to - tween.from) * progress;
        displayed.set(key, value);
        tween.el.textContent = tween.format(value);
        if (tween.inkTo) {
          const rgb = done ? tween.inkToRgb : mixRgb(tween.inkFromRgb, tween.inkToRgb, progress);
          tween.el.style.color = done ? tween.inkTo : `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`;
          displayedInk.set(key, rgb);
        }
      }
    },
  };

  // ---- flash proxy: per-cell tint colour, one shared fade ----------------
  let flashAlpha = 0;
  const flashCells = new Map();

  const flashProxy = {
    get alpha() {
      return flashAlpha;
    },
    set alpha(alpha) {
      flashAlpha = alpha;
      for (const flash of flashCells.values()) {
        if (alpha <= 0) {
          flash.el.style.backgroundColor = "";
          continue;
        }
        const [r, g, b] = flash.rgb;
        flash.el.style.backgroundColor = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      }
    },
  };

  const clearFlashTints = () => {
    for (const flash of flashCells.values()) flash.el.style.backgroundColor = "";
    flashCells.clear();
  };

  let valuesAnimation = null;
  let flashAnimation = null;
  let reorderAnimation = null;

  // ---- controls ------------------------------------------------------------
  const controls = document.createElement("div");
  controls.className = "lt-controls";

  const tickButton = document.createElement("button");
  tickButton.type = "button";
  tickButton.className = "lt-btn";
  tickButton.dataset.action = "tick";
  tickButton.textContent = "Tick";

  const autoButton = document.createElement("button");
  autoButton.type = "button";
  autoButton.className = "lt-btn";
  autoButton.dataset.action = "auto";
  autoButton.textContent = "Auto";
  autoButton.setAttribute("aria-pressed", "false");

  const stamp = document.createElement("span");
  stamp.className = "lt-stamp";
  stamp.dataset.role = "stamp";
  stamp.textContent = `Updated ${timeLabel()}`;

  controls.append(tickButton, autoButton, stamp);
  figure.appendChild(controls);
  container.appendChild(figure);

  // ---- FLIP reorder --------------------------------------------------------
  function reorderRows() {
    const entriesBefore = [...rowEntries.values()];
    const before = new Map();
    for (const entry of entriesBefore) {
      before.set(entry.data.symbol, entry.row.getBoundingClientRect().top);
    }

    const ordered = [...entriesBefore].sort(
      (a, b) => b.data.pnl - a.data.pnl || a.data.symbol.localeCompare(b.data.symbol),
    );
    const orderChanged = ordered.some((entry, index) => entry.row !== entriesBefore[index].row);
    for (const entry of ordered) tbody.appendChild(entry.row);
    if (!orderChanged) return;

    if (reducedMotion) return;

    const moved = [];
    for (const entry of ordered) {
      const delta = before.get(entry.data.symbol) - entry.row.getBoundingClientRect().top;
      if (Math.abs(delta) > 0.5) moved.push({ row: entry.row, delta });
    }
    if (!moved.length) return;

    for (const item of moved) {
      item.row.style.transform = `translateY(${item.delta}px)`;
      item.row.style.willChange = "transform";
    }

    const movedRows = moved.map((item) => item.row);
    reorderAnimation = animate(movedRows, {
      id: "table reorder",
      y: { to: 0 },
      duration: 400,
      ease: "out(3)",
      onComplete: () => {
        for (const row of movedRows) {
          row.style.transform = "";
          row.style.willChange = "";
        }
      },
    });
  }

  // ---- one tick ------------------------------------------------------------
  function tick() {
    if (valuesAnimation) valuesAnimation.cancel();
    if (flashAnimation) flashAnimation.cancel();
    if (reorderAnimation) reorderAnimation.cancel();
    for (const entry of rowEntries.values()) {
      entry.row.style.transform = "";
      entry.row.style.willChange = "";
    }
    clearFlashTints();

    const previousLtp = new Map();
    const previousPnl = new Map();
    for (const [symbol, entry] of rowEntries) {
      previousLtp.set(symbol, entry.data.ltp);
      previousPnl.set(symbol, entry.data.pnl);
    }

    const shockIndex = Math.floor(random() * rowEntries.size);
    let index = 0;
    for (const entry of rowEntries.values()) {
      const magnitude = index === shockIndex ? SHOCK_DRIFT : BASE_DRIFT;
      const drift = (random() * 2 - 1) * magnitude;
      entry.data.ltp = round2(Math.max(1, entry.data.ltp * (1 + drift)));
      const direction = entry.data.side === "BUY" ? 1 : -1;
      entry.data.pnl = round2((entry.data.ltp - entry.data.entry) * entry.data.qty * direction);
      entry.data.pnlPct = round2(((entry.data.ltp - entry.data.entry) / entry.data.entry) * 100 * direction);
      index += 1;
    }

    // Measure and reorder before the text changes.
    reorderRows();

    cellTweens.clear();
    for (const [symbol, entry] of rowEntries) {
      const ltpKey = `${symbol}|ltp`;
      const pnlKey = `${symbol}|pnl`;
      const pnlPctKey = `${symbol}|pnlPct`;
      const ltpFrom = displayed.get(ltpKey) ?? previousLtp.get(symbol);
      const pnlFrom = displayed.get(pnlKey) ?? previousPnl.get(symbol);
      const pnlPctFrom = displayed.get(pnlPctKey) ?? previousPnl.get(symbol);

      if (ltpFrom !== entry.data.ltp) {
        cellTweens.set(ltpKey, {
          el: entry.cells.ltp,
          from: ltpFrom,
          to: entry.data.ltp,
          format: formatPrice,
        });
        flashCells.set(ltpKey, {
          el: entry.cells.ltp,
          rgb: entry.data.ltp > ltpFrom ? UP_RGB : DOWN_RGB,
        });
      }
      if (pnlFrom !== entry.data.pnl) {
        cellTweens.set(pnlKey, {
          el: entry.cells.pnl,
          from: pnlFrom,
          to: entry.data.pnl,
          format: formatRupees,
          inkFromRgb: displayedInk.get(pnlKey) ?? hexToRgb(inkFor(pnlFrom)),
          inkToRgb: hexToRgb(inkFor(entry.data.pnl)),
          inkTo: inkFor(entry.data.pnl),
        });
        flashCells.set(pnlKey, {
          el: entry.cells.pnl,
          rgb: entry.data.pnl > pnlFrom ? UP_RGB : DOWN_RGB,
        });
      }
      if (pnlPctFrom !== entry.data.pnlPct) {
        cellTweens.set(pnlPctKey, {
          el: entry.cells.pnlPct,
          from: pnlPctFrom,
          to: entry.data.pnlPct,
          format: formatPercent,
          inkFromRgb: displayedInk.get(pnlPctKey) ?? hexToRgb(inkFor(pnlPctFrom)),
          inkToRgb: hexToRgb(inkFor(entry.data.pnlPct)),
          inkTo: inkFor(entry.data.pnlPct),
        });
        flashCells.set(pnlPctKey, {
          el: entry.cells.pnlPct,
          rgb: entry.data.pnlPct > pnlPctFrom ? UP_RGB : DOWN_RGB,
        });
      }
    }

    valuesProgress = 0;
    flashAlpha = 0;
    valuesAnimation = animate(valuesProxy, {
      id: "table values",
      progress: { from: 0, to: 1 },
      duration: VALUE_TWEEN_MS,
      ease: "out(3)",
    });
    flashAnimation = animate(flashProxy, {
      id: "table flashes",
      alpha: { from: 0.22, to: 0 },
      duration: FLASH_MS,
      ease: "out(2)",
    });

    // Reduced motion: keep the calls (and their editor rows) but finish at once.
    if (reducedMotion) {
      valuesAnimation.complete();
      flashAnimation.complete();
    }

    stamp.textContent = `Updated ${timeLabel()}`;
  }

  let autoTimer = 0;
  function setAuto(on) {
    autoButton.setAttribute("aria-pressed", String(on));
    autoButton.textContent = on ? "Auto: on" : "Auto";
    if (autoTimer) {
      window.clearInterval(autoTimer);
      autoTimer = 0;
    }
    if (on) {
      tick();
      autoTimer = window.setInterval(tick, AUTO_TICK_MS);
    }
  }

  tickButton.addEventListener("click", tick);
  autoButton.addEventListener("click", () => {
    setAuto(autoButton.getAttribute("aria-pressed") !== "true");
  });
}
