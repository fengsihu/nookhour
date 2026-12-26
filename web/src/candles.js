// 由 web/app.js 自动拆分（原行区间：2274-2774）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, $$, displayAppName, esc, fmtDay, fmtDuration, pad, parseLocalDate, setText } from "./dom.js";
import { reviewLang } from "./review.js";
import { API_TOKEN, params, requestedDay, state } from "./state.js";
import { APP_CATEGORIES, CATEGORY_COLORS, CATEGORY_LABELS } from "./texts.js";

export const CANDLE_TEXT = {
  zh: {
    total: "全天", blocks: "6 小时段", empty: "还没有足够的数据生成 K 线",
    intensitySub: "开盘 = 00–06 时，收盘 = 18–24 时；高低 = 四个 6 小时段中的最高 / 最低。悬停查看全天总量。",
    totalSub: "开盘 = 前一日总时长，收盘 = 当日总时长；直接看每日总时长的涨跌。",
    firstBlock: "第一段", lastBlock: "最后段", prevDay: "前一日", today: "当日",
    legendUpFirst: "最后一段不低于第一段", legendDownFirst: "最后一段少于第一段",
    legendUpTotal: "当日不低于前一日", legendDownTotal: "当日少于前一日",
    legendNoteIntensity: "概念版 · 按 6 小时时段拆分", legendNoteTotal: "概念版 · 每日总量涨跌",
    titleIntraday: "使用分时 K 线", titleMulti: "每日使用 K 线",
    intradaySub: "每 15 分钟一根蜡烛；开/收 = 首/末 5 分钟，高低 = 5 分钟段最高/最低。悬停查看时段。",
    intradayLegendUp: "尾段不低于首段", intradayLegendDown: "尾段少于首段", intradayLegendNote: "概念版 · 当日 15 分钟分时",
    titleIntradayLine: "使用分时走势", intradayLineSub: "绿色曲线 = 当天累计使用；橙色曲线 = 每 15 分钟使用量（从 0 基线起）。悬停查看时段。",
    intradayLineLegendUp: "累计使用", intradayLineLegendDown: "15 分钟用量", intradayLineLegendNote: "概念版 · 当日分时走势",
    categoryTitle: "每日分类构成", peakLabel: "峰值日", focusLabel: "本期专注率", focusNote: "工作 + 学习", mainApp: "主要", categoryHint: "下方色条 = 每日分类构成。",
  },
  en: {
    total: "Total", blocks: "6h blocks", empty: "Not enough data for a candle chart yet",
    intensitySub: "Open = 00–06, close = 18–24; high/low = busiest / quietest 6-hour block. Hover for the full-day total.",
    totalSub: "Open = previous day's total, close = today's total; view the daily-total change directly.",
    firstBlock: "First block", lastBlock: "Last block", prevDay: "Previous", today: "Today",
    legendUpFirst: "Last block ≥ first block", legendDownFirst: "Last block < first block",
    legendUpTotal: "Today ≥ previous day", legendDownTotal: "Today < previous day",
    legendNoteIntensity: "Concept view · split into 6-hour blocks", legendNoteTotal: "Concept view · daily-total change",
    titleIntraday: "Intraday K-line", titleMulti: "Daily usage K-line",
    intradaySub: "One candle every 15 minutes; open/close = first/last 5 minutes, high/low = 5-minute extremes. Hover for details.",
    intradayLegendUp: "Last 5m ≥ first 5m", intradayLegendDown: "Last 5m < first 5m", intradayLegendNote: "Concept view · 15-minute intraday",
    titleIntradayLine: "Intraday usage trend", intradayLineSub: "Green = cumulative usage; orange = usage per 15 minutes from a zero baseline. Hover for details.",
    intradayLineLegendUp: "Cumulative", intradayLineLegendDown: "15-min usage", intradayLineLegendNote: "Concept view · intraday trend",
    categoryTitle: "Daily category mix", peakLabel: "Peak day", focusLabel: "Focus ratio", focusNote: "Work + learning", mainApp: "Top", categoryHint: "Bars below = daily category mix.",
  },
  ja: {
    total: "全体", blocks: "6時間ブロック", empty: "K線を作成するためのデータがまだありません",
    intensitySub: "始値＝00–06時、終値＝18–24時。高値・安値＝4つの6時間ブロックの最大／最小。ホバーで1日の合計を表示。",
    totalSub: "始値＝前日の合計、終値＝当日の合計。1日の合計時間の変化を表示します。",
    firstBlock: "最初のブロック", lastBlock: "最後のブロック", prevDay: "前日", today: "当日",
    legendUpFirst: "最後のブロックが最初以上", legendDownFirst: "最後のブロックが最初未満",
    legendUpTotal: "当日が前日以上", legendDownTotal: "当日が前日未満",
    legendNoteIntensity: "コンセプト版・6時間ブロック単位", legendNoteTotal: "コンセプト版・1日の合計の変化",
    titleIntraday: "当日分足 K線", titleMulti: "日別使用 K線",
    intradaySub: "15分ごとに1本。始値・終値＝最初／最後の5分、高値・安値＝5分間の最大／最小。ホバーで詳細。",
    intradayLegendUp: "最後の5分が最初以上", intradayLegendDown: "最後の5分が最初未満", intradayLegendNote: "コンセプト版・当日15分足",
    titleIntradayLine: "当日の使用推移", intradayLineSub: "緑＝当日の累計使用、オレンジ＝15分ごとの使用量（0から）。ホバーで詳細。",
    intradayLineLegendUp: "累計使用", intradayLineLegendDown: "15分の使用量", intradayLineLegendNote: "コンセプト版・当日の推移",
    categoryTitle: "日別カテゴリ構成", peakLabel: "ピーク日", focusLabel: "集中率", focusNote: "仕事 + 学習", mainApp: "主な", categoryHint: "下の色バー＝日別カテゴリ構成。",
  },
};

export function candleText() {
  return CANDLE_TEXT[reviewLang()] || CANDLE_TEXT.zh;
}

export function candleDateLabel(dateString) {
  const locale = reviewLang() === "en" ? "en-US" : reviewLang() === "ja" ? "ja-JP" : "zh-CN";
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", weekday: "short" }).format(parseLocalDate(dateString));
}

export async function loadCandles() {
  if (state.candleLoading) return;
  const request = ++state.candleRequest;
  const requestedDay = state.selectedDay;
  state.candleLoading = true;
  try {
    const params = new URLSearchParams({ days: String(state.candleDays), day: requestedDay });
    const response = await fetch(`/api/usage-candles?${params}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (request !== state.candleRequest) return;
    state.candleData = Array.isArray(payload.candles) ? payload.candles : [];
    state.candleDay = requestedDay;
    renderCandles(state.candleData);
  } catch (error) {
    if (request === state.candleRequest) {
      $("#candleChart").innerHTML = `<div class="candle-empty">${esc(candleText().empty)}</div>`;
    }
  } finally {
    if (request === state.candleRequest) {
      state.candleLoading = false;
      if (requestedDay !== state.selectedDay) loadCandles();
    }
  }
}

export function updateCandleControls() {
  const intraday = state.candleMode === "intraday";
  const copy = candleText();
  const metric = $("#candleMetricGroup");
  const range = $("#candleRangeGroup");
  const style = $("#candleStyleGroup");
  if (metric) metric.hidden = intraday;
  if (range) range.hidden = intraday;
  if (style) style.hidden = !intraday;
  setText("candleTitle", intraday
    ? (state.intradayStyle === "candle" ? copy.titleIntraday : copy.titleIntradayLine)
    : copy.titleMulti);
  setText("candleEyebrow", intraday ? (state.intradayStyle === "candle" ? "INTRADAY CANDLES" : "INTRADAY TREND") : "DAILY CANDLES");
}

export async function loadIntraday() {
  if (state.intradayLoading) return;
  const request = ++state.intradayRequest;
  const requestedDay = state.selectedDay;
  state.intradayLoading = true;
  try {
    const params = new URLSearchParams({ day: requestedDay, minutes: "15", sub: "5" });
    const response = await fetch(`/api/usage-intraday?${params}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (request !== state.intradayRequest) return;
    state.intradayData = Array.isArray(payload.candles) ? payload.candles : [];
    state.intradayDay = requestedDay;
    renderIntraday(state.intradayData);
  } catch (error) {
    if (request === state.intradayRequest) {
      $("#candleChart").innerHTML = `<div class="candle-empty">${esc(candleText().empty)}</div>`;
    }
  } finally {
    if (request === state.intradayRequest) {
      state.intradayLoading = false;
      if (requestedDay !== state.selectedDay && state.candleMode === "intraday") loadIntraday();
    }
  }
}

export function intradayTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}`;
}

export function renderIntraday(candles) {
  const breakdown = $("#candleBreakdown");
  if (breakdown) breakdown.hidden = true;
  if (state.intradayStyle !== "candle") {
    renderIntradayLine(candles);
    return;
  }
  renderIntradayCandles(candles);
}

export function renderIntradayCandles(candles) {
  const chart = $("#candleChart");
  const tip = $("#candleTooltip");
  if (tip) tip.hidden = true;
  const copy = candleText();
  const card = $(".candle-card");
  if (card) card.classList.remove("line-mode");
  setText("candleTitle", copy.titleIntraday);
  setText("candleSub", copy.intradaySub);
  setText("candleLegendUp", copy.intradayLegendUp);
  setText("candleLegendDown", copy.intradayLegendDown);
  setText("candleLegendNote", copy.intradayLegendNote);
  const maLegend = $("#candleMaLegend");
  if (maLegend) maLegend.hidden = true;
  const breakdown = $("#candleBreakdown");
  if (breakdown) breakdown.hidden = true;
  if (!candles || !candles.length || !candles.some((candle) => Number(candle.total) > 0)) {
    chart.innerHTML = `<div class="candle-empty">${esc(copy.empty)}</div>`;
    return;
  }
  const width = 960;
  const height = 300;
  const left = 46;
  const right = 16;
  const top = 18;
  const plotBottom = 198;
  const categoryTop = 242;
  const categoryHeight = 16;
  const plotW = width - left - right;
  const plotH = plotBottom - top;
  const max = 300;
  const step = plotW / candles.length;
  const bodyW = Math.max(2, Math.min(10, step * 0.58));
  const y = (value) => top + plotH - (Number(value) || 0) / max * plotH;
  state.candleSeries = candles;
  const tickEvery = Math.max(1, Math.ceil(candles.length / 12));
  const lines = [];
  for (let minute = 0; minute <= 5; minute++) {
    const value = minute * 60;
    const yPos = y(value);
    lines.push(`<line class="candle-gridline" x1="${left}" y1="${yPos}" x2="${width - right}" y2="${yPos}"/>`);
    lines.push(`<text class="candle-axis-label" x="${left - 9}" y="${yPos + 3}" text-anchor="end">${minute}m</text>`);
  }
  candles.forEach((candle, index) => {
    const center = left + step * index + step / 2;
    if (index % tickEvery === 0 || index === candles.length - 1) {
      lines.push(`<text class="candle-axis-date" x="${center}" y="${height - 7}" text-anchor="middle">${intradayTime(candle.start_seconds)}</text>`);
    }
    const open = Number(candle.open) || 0;
    const close = Number(candle.close) || 0;
    const high = Number(candle.high) || 0;
    const low = Number(candle.low) || 0;
    const up = close >= open;
    const cls = up ? "up" : "down";
    const bodyTop = Math.min(y(open), y(close));
    const bodyHeight = Math.max(1.5, Math.abs(y(open) - y(close)));
    lines.push(`<g class="candle-group ${cls}" data-index="${index}">
      <line class="candle-wick" x1="${center}" y1="${y(high)}" x2="${center}" y2="${y(low)}"/>
      <rect class="candle-body" x="${center - bodyW / 2}" y="${bodyTop}" width="${bodyW}" height="${bodyHeight}" rx="1.5"/>
    </g>`);
  });
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="当日使用分时 K 线">
    <g class="candle-grid">${lines.filter((line) => line.startsWith("<line")).join("")}</g>
    <g class="candle-labels">${lines.filter((line) => line.startsWith("<text")).join("")}</g>
    <g class="candle-series">${lines.filter((line) => line.startsWith("<g")).join("")}</g>
  </svg>`;
}

export function renderIntradayLine(candles) {
  const chart = $("#candleChart");
  const tip = $("#candleTooltip");
  if (tip) tip.hidden = true;
  const copy = candleText();
  setText("candleTitle", copy.titleIntradayLine);
  setText("candleSub", copy.intradayLineSub);
  setText("candleLegendUp", copy.intradayLineLegendUp);
  setText("candleLegendDown", copy.intradayLineLegendDown);
  setText("candleLegendNote", copy.intradayLineLegendNote);
  const maLegend = $("#candleMaLegend");
  if (maLegend) maLegend.hidden = true;
  const card = $(".candle-card");
  if (card) card.classList.add("line-mode");
  if (!candles || !candles.length || !candles.some((candle) => Number(candle.total) > 0)) {
    chart.innerHTML = `<div class="candle-empty">${esc(copy.empty)}</div>`;
    return;
  }
  const width = 960;
  const height = 300;
  const left = 46;
  const right = 44;
  const top = 18;
  const mainBottom = 248;
  const plotW = width - left - right;
  const step = plotW / candles.length;
  let running = 0;
  const points = candles.map((candle) => {
    running += Number(candle.total) || 0;
    return {
      total: Number(candle.total) || 0,
      cumulative: running,
      start_seconds: Number(candle.start_seconds) || 0,
    };
  });
  state.intradayCumulative = points;
  const rawMax = Math.max(running, 1);
  const axisStep = [900, 1800, 3600, 7200, 10800, 21600].find((value) => Math.ceil(rawMax / value) <= 6) || 21600;
  const max = Math.ceil(rawMax / axisStep) * axisStep;
  const y = (value) => mainBottom - (Number(value) || 0) / max * (mainBottom - top);
  const parts = [];
  const gridLines = Math.max(1, Math.round(max / axisStep));
  for (let i = 0; i <= gridLines; i++) {
    const value = axisStep * i;
    const yPos = y(value);
    parts.push(`<line class="candle-gridline" x1="${left}" y1="${yPos}" x2="${width - right}" y2="${yPos}"/>`);
    parts.push(`<text class="candle-axis-label" x="${left - 9}" y="${yPos + 3}" text-anchor="end">${esc(fmtDuration(value, "compact"))}</text>`);
  }
  const linePoints = points.map((point, index) => {
    const x = left + step * index + step / 2;
    return `${x.toFixed(1)},${y(point.cumulative).toFixed(1)}`;
  });
  const rateMax = 900;
  const rateY = (value) => mainBottom - (Number(value) || 0) / rateMax * (mainBottom - top);
  const ratePoints = points.map((point, index) => {
    const x = left + step * index + step / 2;
    return `${x.toFixed(1)},${rateY(point.total).toFixed(1)}`;
  });
  const area = [`M${left},${mainBottom}`, ...linePoints.map((point) => `L${point}`), `L${width - right},${mainBottom}`, "Z"].join(" ");
  parts.push(`<path class="candle-area" d="${area}"/>`);
  parts.push(`<path class="candle-line" d="M${linePoints.join(" L")}"/>`);
  const rateBaseline = `${left},${rateY(0)}`;
  const rateArea = [`M${left},${mainBottom}`, `L${rateBaseline}`, ...ratePoints.map((point) => `L${point}`), `L${width - right},${mainBottom}`, "Z"].join(" ");
  parts.push(`<path class="candle-rate-area" d="${rateArea}"/>`);
  parts.push(`<path class="candle-rate-line" d="M${rateBaseline} L${ratePoints.join(" L")}"/>`);
  [0, 5, 10, 15].forEach((minute) => {
    const yPos = rateY(minute * 60);
    parts.push(`<text class="candle-axis-label candle-axis-rate" x="${width - right + 9}" y="${yPos + 3}" text-anchor="start">${minute}m</text>`);
  });
  const tickEvery = Math.max(1, Math.ceil(candles.length / 12));
  candles.forEach((candle, index) => {
    const x = left + step * index + step / 2;
    if (index % tickEvery === 0 || index === candles.length - 1) {
      parts.push(`<text class="candle-axis-date" x="${x}" y="${height - 7}" text-anchor="middle">${intradayTime(candle.start_seconds)}</text>`);
    }
    parts.push(`<g class="candle-group line-hit" data-index="${index}"><rect class="candle-hit" x="${left + step * index}" y="${top}" width="${step}" height="${mainBottom - top}" fill="transparent"/></g>`);
  });
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="当日使用分时走势">
    <g class="candle-grid">${parts.filter((part) => part.startsWith("<line")).join("")}</g>
    <g class="candle-labels">${parts.filter((part) => part.startsWith("<text")).join("")}</g>
    <g class="candle-series">${parts.filter((part) => part.startsWith("<path")).join("")}</g>
    <g class="candle-hits">${parts.filter((part) => part.startsWith("<g")).join("")}</g>
  </svg>`;
}

export function showIntradayTooltip(index, event) {
  const candle = state.intradayData?.[index];
  const tip = $("#candleTooltip");
  const wrap = $(".candle-chart-wrap");
  if (!candle || !tip || !wrap) return;
  const start = Number(candle.start_seconds) || 0;
  if (state.intradayStyle !== "candle") {
    const point = state.intradayCumulative?.[index];
    tip.innerHTML = `<strong>${intradayTime(start)} – ${intradayTime(start + 900)}</strong>
      <span>本段使用：${esc(fmtDuration(Number(candle.total) || 0))}</span>
      <span>累计到此刻：${esc(fmtDuration(Number(point?.cumulative) || 0))}</span>`;
  } else {
    tip.innerHTML = `<strong>${intradayTime(start)} – ${intradayTime(start + 900)}</strong>
      <span>本段使用：${esc(fmtDuration(Number(candle.total) || 0))}</span>
      <span>首 5 分 ${esc(fmtDuration(Number(candle.open) || 0, "compact"))} · 末 5 分 ${esc(fmtDuration(Number(candle.close) || 0, "compact"))}</span>
      <small>5 分钟高/低：${esc(fmtDuration(Number(candle.high) || 0, "compact"))} / ${esc(fmtDuration(Number(candle.low) || 0, "compact"))}</small>`;
  }
  const rect = wrap.getBoundingClientRect();
  const x = Math.min(rect.width - 190, Math.max(8, event.clientX - rect.left + 14));
  const yPos = Math.max(8, event.clientY - rect.top - 80);
  tip.style.left = `${x}px`;
  tip.style.top = `${yPos}px`;
  tip.hidden = false;
}

export function renderCandles(candles) {
  const chart = $("#candleChart");
  const tip = $("#candleTooltip");
  if (tip) tip.hidden = true;
  const initialBreakdown = $("#candleBreakdown");
  if (initialBreakdown) initialBreakdown.hidden = true;
  if (!candles || !candles.length || !candles.some((candle) => Number(candle.total) > 0)) {
    chart.innerHTML = `<div class="candle-empty">${esc(candleText().empty)}</div>`;
    return;
  }
  const width = 960;
  const height = 300;
  const left = 46;
  const right = 16;
  const top = 18;
  const plotBottom = 198;
  const categoryTop = 242;
  const categoryHeight = 16;
  const plotW = width - left - right;
  const plotH = plotBottom - top;
  const totalMode = state.candleMetric === "total";
  let previousTotal = 0;
  const series = candles.map((candle) => {
    if (totalMode) {
      const open = previousTotal;
      const close = Number(candle.total) || 0;
      previousTotal = close;
      return { ...candle, open, close, high: Math.max(open, close), low: Math.min(open, close) };
    }
    const blocks = (candle.blocks || [0, 0, 0, 0]).map((value) => Number(value) || 0);
    return {
      ...candle,
      open: blocks[0],
      close: blocks[3],
      high: Math.max(...blocks),
      low: Math.min(...blocks),
    };
  });
  state.candleSeries = series;
  const copy = candleText();
  const candleCard = $(".candle-card");
  if (candleCard) candleCard.classList.remove("line-mode");
  setText("candleTitle", copy.titleMulti);
  setText("candleSub", totalMode ? copy.totalSub : copy.intensitySub);
  setText("candleLegendUp", totalMode ? copy.legendUpTotal : copy.legendUpFirst);
  setText("candleLegendDown", totalMode ? copy.legendDownTotal : copy.legendDownFirst);
  setText("candleLegendNote", totalMode ? copy.legendNoteTotal : copy.legendNoteIntensity);
  const maLegend = $("#candleMaLegend");
  if (maLegend) maLegend.hidden = false;
  const rawMax = Math.max(...series.map((c) => Number(c.high) || 0), 1);
  const axisStep = [900, 1800, 3600, 7200, 10800, 21600].find((value) => Math.ceil(rawMax / value) <= 6) || 21600;
  const max = Math.ceil(rawMax / axisStep) * axisStep;
  const step = plotW / series.length;
  const bodyW = Math.max(4, Math.min(24, step * 0.54));
  const y = (value) => top + plotH - (Number(value) || 0) / max * plotH;
  const locale = reviewLang() === "en" ? "en-US" : reviewLang() === "ja" ? "ja-JP" : "zh-CN";
  const xLabel = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" });
  const lines = [];
  const gridLines = Math.max(1, Math.round(max / axisStep));
  for (let i = 0; i <= gridLines; i++) {
    const value = axisStep * i;
    const yPos = y(value);
    lines.push(`<line class="candle-gridline" x1="${left}" y1="${yPos}" x2="${width - right}" y2="${yPos}"/>`);
    lines.push(`<text class="candle-axis-label" x="${left - 9}" y="${yPos + 3}" text-anchor="end">${esc(fmtDuration(value, "compact"))}</text>`);
  }
  const tickEvery = Math.max(1, Math.ceil(series.length / 8));
  series.forEach((candle, index) => {
    const center = left + step * index + step / 2;
    if (index % tickEvery === 0 || index === series.length - 1) {
      const date = parseLocalDate(candle.date);
      lines.push(`<text class="candle-axis-date" x="${center}" y="${height - 7}" text-anchor="middle">${esc(xLabel.format(date))}</text>`);
    }
    const open = Number(candle.open) || 0;
    const close = Number(candle.close) || 0;
    const high = Number(candle.high) || 0;
    const low = Number(candle.low) || 0;
    const up = close >= open;
    const cls = up ? "up" : "down";
    const bodyTop = Math.min(y(open), y(close));
    const bodyHeight = Math.max(1.5, Math.abs(y(open) - y(close)));
    lines.push(`<g class="candle-group ${cls}" data-index="${index}">
      <line class="candle-wick" x1="${center}" y1="${y(high)}" x2="${center}" y2="${y(low)}"/>
      <rect class="candle-body" x="${center - bodyW / 2}" y="${bodyTop}" width="${bodyW}" height="${bodyHeight}" rx="1.5"/>
    </g>`);
  });
  const categoryParts = [];
  series.forEach((candle, index) => {
    const total = Number(candle.total) || 0;
    if (!total) return;
    const center = left + step * index + step / 2;
    let offset = center - bodyW / 2;
    (candle.categories || []).forEach((category) => {
      const seconds = Number(category.seconds) || 0;
      if (seconds <= 0) return;
      const widthPx = bodyW * seconds / total;
      categoryParts.push(`<rect class="candle-category-bar" x="${offset.toFixed(2)}" y="${categoryTop}" width="${Math.max(0.8, widthPx).toFixed(2)}" height="${categoryHeight}" fill="${esc(category.color || CATEGORY_COLORS[category.key] || "#7B858A")}"><title>${esc(category.label || CATEGORY_LABELS[category.key] || "其他")} ${Math.round(seconds / total * 100)}%</title></rect>`);
      offset += widthPx;
    });
  });
  let peakIndex = 0;
  series.forEach((candle, index) => {
    if ((Number(candle.total) || 0) > (Number(series[peakIndex]?.total) || 0)) peakIndex = index;
  });
  const peak = series[peakIndex];
  const peakCenter = left + step * peakIndex + step / 2;
  const markerParts = [];
  if (Number(peak?.total) > 0) {
    const markerY = Math.max(top + 5, y(peak.high) - 7);
    markerParts.push(`<line class="candle-peak-guide" x1="${peakCenter}" y1="${top}" x2="${peakCenter}" y2="${plotBottom}"/>`);
    markerParts.push(`<circle class="candle-peak-dot" cx="${peakCenter}" cy="${markerY}" r="3"/>`);
  }
  const closes = series.map((candle) => Number(candle.close) || 0);
  $$("#candleMaLegend [data-ma]").forEach((node) => {
    node.hidden = closes.length < Number(node.dataset.ma);
  });
  const maPaths = [];
  [[5, "ma5"], [10, "ma10"], [20, "ma20"]].forEach(([period, cls]) => {
    const coords = [];
    for (let i = period - 1; i < closes.length; i++) {
      const average = closes.slice(i - period + 1, i + 1).reduce((sum, value) => sum + value, 0) / period;
      const x = left + step * i + step / 2;
      coords.push(`${x.toFixed(1)},${y(average).toFixed(1)}`);
    }
    if (coords.length) maPaths.push(`<path class="candle-ma ${cls}" d="M${coords.join(" L")}"/>`);
  });
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="每日使用 K 线">
    <g class="candle-grid">${lines.filter((line) => line.startsWith("<line")).join("")}</g>
    <g class="candle-labels">${lines.filter((line) => line.startsWith("<text")).join("")}</g>
    <g class="candle-series">${lines.filter((line) => line.startsWith("<g")).join("")}</g>
    <g class="candle-ma-series">${maPaths.join("")}</g>
    <g class="candle-markers">${markerParts.join("")}</g>
    <g class="candle-categories">${categoryParts.join("")}</g>
  </svg>`;
  const breakdown = $("#candleBreakdown");
  if (breakdown) {
    breakdown.hidden = false;
    const peakCategory = CATEGORY_LABELS[peak?.top_app_category] || peak?.top_category_label || "其他";
    let focusSeconds = 0;
    let categorySeconds = 0;
    series.forEach((day) => {
      (day.categories || []).forEach((category) => {
        categorySeconds += Number(category.seconds) || 0;
        if (category.key === "work" || category.key === "learning") focusSeconds += Number(category.seconds) || 0;
      });
    });
    setText("candleCategoryLegend", "");
    const legend = $("#candleCategoryLegend");
    if (legend) {
      legend.innerHTML = `<span class="candle-cat-title">${esc(copy.categoryTitle)}</span>` + APP_CATEGORIES.map((category) => `<span><i style="background:${category.color}"></i>${esc(category.label)}</span>`).join("");
    }
    const insights = $("#candleInsights");
    if (insights) {
      insights.innerHTML = `<div class="candle-insight"><span>${esc(copy.peakLabel)}</span><strong>${esc(fmtDay(peak.date))} · ${esc(fmtDuration(Number(peak.total) || 0, "compact"))}</strong><small>${esc(copy.mainApp)} ${esc(displayAppName(peak.top_app || "—"))} · ${esc(peakCategory)}</small></div>
        <div class="candle-insight"><span>${esc(copy.focusLabel)}</span><strong>${Math.round(categorySeconds ? focusSeconds / categorySeconds * 100 : 0)}%</strong><small>${esc(copy.focusNote)}</small></div>`;
    }
  }
}

export function showCandleTooltip(index, event) {
  const candle = state.candleSeries?.[index];
  const tip = $("#candleTooltip");
  const wrap = $(".candle-chart-wrap");
  if (!candle || !tip || !wrap) return;
  const copy = candleText();
  const blocks = (candle.blocks || []).map((value) => fmtDuration(Number(value) || 0, "compact")).join(" · ");
  const pair = state.candleMetric === "total"
    ? `${esc(copy.prevDay)} ${esc(fmtDuration(Number(candle.open) || 0, "compact"))} · ${esc(copy.today)} ${esc(fmtDuration(Number(candle.close) || 0, "compact"))}`
    : `${esc(copy.firstBlock)} ${esc(fmtDuration(Number(candle.open) || 0, "compact"))} · ${esc(copy.lastBlock)} ${esc(fmtDuration(Number(candle.close) || 0, "compact"))}`;
  tip.innerHTML = `<strong>${esc(candleDateLabel(candle.date))}</strong>
    <span>${esc(copy.total)}：${esc(fmtDuration(Number(candle.total) || 0))}</span>
    <span>${pair}</span>
    <small>${esc(copy.blocks)}：${esc(blocks)}</small>`;
  const rect = wrap.getBoundingClientRect();
  const x = Math.min(rect.width - 190, Math.max(8, event.clientX - rect.left + 14));
  const yPos = Math.max(8, event.clientY - rect.top - 80);
  tip.style.left = `${x}px`;
  tip.style.top = `${yPos}px`;
  tip.hidden = false;
}

export function hideCandleTooltip() {
  const tip = $("#candleTooltip");
  if (tip) tip.hidden = true;
}
