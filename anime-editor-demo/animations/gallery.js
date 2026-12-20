import "@animatorkit/editor";
import "./animations.css";
import { mountNiftyCandles } from "./nifty-candles.js";
import { mountPatternGridCard } from "./pattern-grid-card.js";
import { mountMoneyFlow } from "./money-flow.js";

mountNiftyCandles(document.getElementById("mount-nifty"));
mountPatternGridCard(document.getElementById("mount-card"));
mountMoneyFlow(document.getElementById("mount-flow"));
