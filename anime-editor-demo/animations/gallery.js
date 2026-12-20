import "@animatorkit/editor";
import "./animations.css";
import { mountNiftyCandles } from "./nifty-candles.js";
import { mountPatternGridCard } from "./pattern-grid-card.js";
import { mountMoneyFlow } from "./money-flow.js";
import { mountLiveTable } from "./live-table.js";

mountNiftyCandles(document.getElementById("mount-nifty"));
mountPatternGridCard(document.getElementById("mount-card"));
mountMoneyFlow(document.getElementById("mount-flow"));
mountLiveTable(document.getElementById("mount-table"));
