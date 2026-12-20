import "@animatorkit/editor";
import { mountNiftyCandles } from "./animations/nifty-candles.js";

const chart = document.getElementById("chart");
if (chart) mountNiftyCandles(chart);
