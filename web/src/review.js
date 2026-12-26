// 由 web/app.js 自动拆分（原行区间：3296-3705）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { postJSON } from "./api.js";
import { $, $$, addDays, appNameTitle, colorFor, displayAppName, esc, fmtDuration, localISODate, pad, parseLocalDate, setText, showToast } from "./dom.js";
import { appIconMarkup } from "./icons.js";
import { goalLabel } from "./ranking.js";
import { API_TOKEN, params, state } from "./state.js";
import { CATEGORY_COLORS, REVIEW_CATEGORY_NAMES, REVIEW_UI, REVIEW_WEEKDAYS } from "./texts.js";


// ------------------------------------------------------------------- review
export function reviewLang() {
  return window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
}

export function reviewUi() {
  return REVIEW_UI[reviewLang()];
}

export function reviewCategoryName(key) {
  return REVIEW_CATEGORY_NAMES[reviewLang()][key] || REVIEW_CATEGORY_NAMES[reviewLang()].other;
}

export function reviewWeekdayName(index) {
  return REVIEW_WEEKDAYS[reviewLang()][index] || "";
}

export function reviewDuration(seconds) {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  if (reviewLang() === "en") return h > 0 ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
  if (reviewLang() === "ja") return h > 0 ? (m ? `${h}時間${m}分` : `${h}時間`) : `${m}分`;
  return h > 0 ? (m ? `${h}小时${m}分` : `${h}小时`) : `${m}分钟`;
}

export function reviewDeltaText(delta) {
  const ui = reviewUi();
  if (delta === null || delta === undefined) return ui.noCompare;
  const value = Number(delta);
  if (Math.abs(value) < 0.1) return ui.deltaSame;
  const pct = Math.abs(value).toFixed(1);
  return value > 0 ? ui.deltaUp.replace("{pct}", pct) : ui.deltaDown.replace("{pct}", pct);
}

export function reviewRangeText(summary) {
  const start = parseLocalDate(summary.start_day);
  const end = parseLocalDate(addDays(summary.end_day, -1));
  const locale = reviewLang() === "en" ? "en-US" : reviewLang() === "ja" ? "ja-JP" : "zh-CN";
  if (summary.period === "month") {
    return new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }).format(start);
  }
  const format = (date) => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(date);
  return `${format(start)} – ${format(end)}`;
}

export function reviewMetric(label, value, sub = "", tone = "") {
  return `<div class="review-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong><small class="${tone}">${esc(sub)}</small></div>`;
}

export function buildReviewInsights(summary) {
  const ui = reviewUi();
  const lang = reviewLang();
  const data = summary.summary;
  const out = [];
  const pick = (zh, en, ja) => lang === "en" ? en : lang === "ja" ? ja : zh;
  if (data.active_seconds <= 0) {
    return [{ tone: "neutral", text: ui.noInsights }];
  }
  if (data.total_delta_percent !== null && data.total_delta_percent !== undefined) {
    const delta = Number(data.total_delta_percent);
    out.push({
      tone: delta < 0 ? "good" : "neutral",
      text: pick(
        `本期共使用 ${reviewDuration(data.active_seconds)}，较上期${delta >= 0 ? "增加" : "减少"} ${Math.abs(delta).toFixed(1)}%。`,
        `This period totals ${reviewDuration(data.active_seconds)}, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)}% from the previous period.`,
        `今期は${reviewDuration(data.active_seconds)}、前期比${delta >= 0 ? "+" : "-"}${Math.abs(delta).toFixed(1)}%です。`
      ),
    });
  }
  const previousActive = Number(summary.comparison.previous_active_seconds || 0);
  const focusDelta = Number(data.focus_ratio) - Number(summary.comparison.previous_focus_ratio || 0);
  if (previousActive > 0 && Math.abs(focusDelta) >= 1) {
    out.push({
      tone: focusDelta >= 0 ? "good" : "warn",
      text: pick(
        `专注占比 ${data.focus_ratio}%，较上期${focusDelta >= 0 ? "上升" : "下降"} ${Math.abs(focusDelta).toFixed(1)} 个百分点。`,
        `Focus ratio is ${data.focus_ratio}%, ${focusDelta >= 0 ? "up" : "down"} ${Math.abs(focusDelta).toFixed(1)} points from the previous period.`,
        `集中率は${data.focus_ratio}%、前期比${focusDelta >= 0 ? "+" : "-"}${Math.abs(focusDelta).toFixed(1)}ポイントです。`
      ),
    });
  }
  const rankedCategories = [...summary.categories].filter((row) => row.seconds > 0).sort((a, b) => b.percent - a.percent);
  if (rankedCategories[0]) {
    const top = rankedCategories[0];
    out.push({
      tone: "neutral",
      text: pick(
        `分类中「${reviewCategoryName(top.key)}」占比最高，为 ${top.percent}%。`,
        `${reviewCategoryName(top.key)} is the largest category at ${top.percent}%.`,
        `カテゴリでは「${reviewCategoryName(top.key)}」が${top.percent}%で最も多くなっています。`
      ),
    });
  }
  const entertainment = summary.categories.find((row) => row.key === "entertainment");
  if (entertainment && (entertainment.percent >= 20 || (previousActive > 0 && entertainment.delta_percent >= 4))) {
    out.push({
      tone: "warn",
      text: pick(
        `娱乐时间占 ${entertainment.percent}%，${entertainment.delta_percent >= 0 ? "比上期有所上升" : "比上期有所下降"}。`,
        `Entertainment accounts for ${entertainment.percent}%, ${entertainment.delta_percent >= 0 ? "up" : "down"} from the previous period.`,
        `娯楽時間は${entertainment.percent}%で、前期より${entertainment.delta_percent >= 0 ? "増加" : "減少"}しています。`
      ),
    });
  }
  if (data.peak_day) {
    const day = parseLocalDate(data.peak_day);
    const hour = Number(data.peak_hour) || 0;
    out.push({
      tone: "good",
      text: pick(
        `${reviewWeekdayName(day.getDay())}最集中，使用 ${reviewDuration(data.peak_day_seconds)}；高峰时段约 ${String(hour).padStart(2, "0")}:00–${String((hour + 1) % 24).padStart(2, "0")}:00。`,
        `${reviewWeekdayName(day.getDay())} was the busiest day at ${reviewDuration(data.peak_day_seconds)}; the peak hour was around ${String(hour).padStart(2, "0")}:00–${String((hour + 1) % 24).padStart(2, "0")}:00.`,
        `${reviewWeekdayName(day.getDay())}が最も集中しており、${reviewDuration(data.peak_day_seconds)}使用しました。ピーク帯は${String(hour).padStart(2, "0")}:00–${String((hour + 1) % 24).padStart(2, "0")}:00頃です。`
      ),
    });
  }
  if (data.night_seconds >= 3600) {
    const percent = data.active_seconds ? Math.round((data.night_seconds / data.active_seconds) * 100) : 0;
    out.push({
      tone: "warn",
      text: pick(
        `深夜 22:00–06:00 使用了 ${reviewDuration(data.night_seconds)}，占本期 ${percent}%。`,
        `${reviewDuration(data.night_seconds)} was used late at night (22:00–06:00), ${percent}% of this period.`,
        `深夜 22:00–06:00 に${reviewDuration(data.night_seconds)}使用し、今期の${percent}%を占めています。`
      ),
    });
  }
  if (previousActive > 0 && summary.new_apps && summary.new_apps.length) {
    const names = summary.new_apps.slice(0, 3).map((app) => displayAppName(app.name)).join("、");
    out.push({
      tone: "neutral",
      text: pick(
        `本期新出现：${names}。`,
        `New this period: ${names}.`,
        `今期新しく使ったアプリ：${names}。`
      ),
    });
  }
  if (data.switches > 0) {
    out.push({
      tone: "neutral",
      text: pick(
        `共切换应用 ${data.switches} 次，最长连续使用 ${reviewDuration(data.longest_seconds)}。`,
        `${data.switches} app switches; longest continuous use was ${reviewDuration(data.longest_seconds)}.`,
        `アプリ切り替えは${data.switches}回、最長連続使用は${reviewDuration(data.longest_seconds)}でした。`
      ),
    });
  }
  return out.slice(0, 6);
}

export function renderReview(summary, notes = {}) {
  state.reviewData = summary;
  const ui = reviewUi();
  $$("[data-review-period]").forEach((button) => {
    button.classList.toggle("active", button.dataset.reviewPeriod === state.reviewPeriod);
  });
  setText("reviewRange", reviewRangeText(summary));
  $("#reviewNext").disabled = Boolean(summary.is_current);
  $("#reviewToday").disabled = Boolean(summary.is_current);
  const data = summary.summary;
  const delta = data.total_delta_percent;
  const tone = delta === null || delta === undefined ? "" : delta > 0 ? "up" : delta < 0 ? "down" : "";
  const previousActive = Number(summary.comparison.previous_active_seconds || 0);
  const focusDelta = Math.round((data.focus_ratio - Number(summary.comparison.previous_focus_ratio || 0)) * 10) / 10;
  $("#reviewMetrics").innerHTML = [
    reviewMetric(ui.total, reviewDuration(data.active_seconds), reviewDeltaText(delta), tone),
    reviewMetric(ui.average, reviewDuration(data.daily_average_seconds), ui.appSub.replace("{days}", String(data.active_days))),
    reviewMetric(ui.focus, `${data.focus_ratio}%`, previousActive > 0 ? ui.focusSub.replace("{delta}", String(focusDelta)) : ui.noCompare),
    reviewMetric(ui.appCount, String(data.app_count), ui.appSub.replace("{days}", String(data.active_days))),
    reviewMetric(ui.switches, String(data.switches), ui.switchSub.replace("{value}", reviewDuration(data.longest_seconds))),
    reviewMetric(ui.peak, data.peak_day ? `${String(data.peak_hour).padStart(2, "0")}:00` : "—", data.peak_day ? reviewWeekdayName(parseLocalDate(data.peak_day).getDay()) : ""),
  ].join("");

  const goalReview = summary.goal_review || [];
  const goalBlock = $("#reviewGoalsBlock");
  if (goalBlock) {
    goalBlock.hidden = !goalReview.length;
    if (goalReview.length) {
      $("#reviewGoals").innerHTML = goalReview.map((goal) => {
        const tone = goal.exceeded_days > 0 ? " warn" : "";
        const extra = goal.exceeded_days > 0
          ? `超出 ${fmtDuration(goal.overrun_seconds, "compact")}`
          : "全部达标";
        return `<div class="review-goal-row">
          <span><b>${esc(goalLabel(goal))}</b><small> · 每日上限 ${fmtDuration(goal.minutes * 60, "compact")}</small></span>
          <span class="review-goal-days${tone}">${goal.achieved_days}/${goal.total_days} 天达标</span>
          <small>日均 ${fmtDuration(goal.average_seconds, "compact")} · ${extra}</small>
        </div>`;
      }).join("");
    }
  }

  const categories = summary.categories.filter((row) => row.seconds > 0);
  setText("reviewFocus", `${data.focus_ratio}%`);
  $("#reviewCategories").innerHTML = categories.length
    ? categories.map((row) => `<div class="review-category">
        <b>${esc(reviewCategoryName(row.key))}</b>
        <span class="review-cat-bar"><i style="width:${Math.max(2, row.percent)}%;--cat-color:${CATEGORY_COLORS[row.key] || CATEGORY_COLORS.other}"></i></span>
        <span>${row.percent}%</span>
      </div>`).join("")
    : `<div class="review-empty">${esc(ui.noApps)}</div>`;

  $("#reviewApps").innerHTML = summary.apps.length
    ? summary.apps.slice(0, 6).map((app, index) => {
        const deltaText = app.delta_percent == null ? "" : `${app.delta_percent >= 0 ? "+" : ""}${app.delta_percent}%`;
        return `<div class="review-app-row" data-app="${esc(app.name)}" title="${esc(appNameTitle(app.name))}">
          <span class="rank-index">${pad(index + 1)}</span>
          <span class="review-app-dot" style="--app-color:${colorFor(app.name)}">${appIconMarkup(app)}</span>
          <span class="review-app-name">${esc(displayAppName(app.name))}</span>
          <span class="review-app-time">${reviewDuration(app.seconds)}</span>
          <span class="review-app-pct">${app.percent}%<small class="review-app-change ${app.delta_percent >= 0 ? "up" : "down"}">${esc(deltaText)}</small></span>
        </div>`;
      }).join("")
    : `<div class="review-empty">${esc(ui.noApps)}</div>`;

  const insights = buildReviewInsights(summary);
  $("#reviewInsights").innerHTML = insights.map((item) => `<div class="review-insight ${item.tone}"><i></i><span>${esc(item.text)}</span></div>`).join("");
  $("#reviewHighlights").value = notes.highlights || "";
  $("#reviewIssues").value = notes.issues || "";
  $("#reviewNext").value = notes.next || "";
  $("#reviewNote").value = notes.notes || "";
  $("#reviewLoading").hidden = true;
  $("#reviewContent").hidden = false;
}

export function refreshReviewNames() {
  if (!state.reviewData) return;
  $$("#reviewApps .review-app-row").forEach((row) => {
    const name = row.querySelector(".review-app-name");
    if (name && row.dataset.app) name.textContent = displayAppName(row.dataset.app);
  });
}

export async function loadReview() {
  if (state.reviewLoading) return;
  state.reviewLoading = true;
  const ui = reviewUi();
  if (!state.reviewAnchor) state.reviewAnchor = state.selectedDay;
  $("#reviewLoading").hidden = false;
  $("#reviewContent").hidden = true;
  $("#reviewLoading").textContent = ui.loading;
  try {
    const params = new URLSearchParams({ period: state.reviewPeriod, day: state.reviewAnchor });
    const response = await fetch(`/api/summary?${params}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (!payload.summary) throw new Error("bad summary");
    renderReview(payload.summary, payload.summary.notes || {});
  } catch (error) {
    $("#reviewLoading").textContent = ui.loadFailed;
  } finally {
    state.reviewLoading = false;
  }
}

export function reviewShift(delta) {
  const anchor = parseLocalDate(state.reviewAnchor || state.selectedDay);
  let next;
  if (state.reviewPeriod === "month") {
    next = new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
  } else {
    next = parseLocalDate(addDays(state.selectedDay ? state.reviewAnchor || state.selectedDay : state.today, delta * 7));
  }
  const today = parseLocalDate(state.today);
  const mondayOf = (value) => parseLocalDate(addDays(localISODate(value), -((value.getDay() + 6) % 7)));
  const nextStart = state.reviewPeriod === "month"
    ? new Date(next.getFullYear(), next.getMonth(), 1)
    : mondayOf(next);
  const currentStart = state.reviewPeriod === "month"
    ? new Date(today.getFullYear(), today.getMonth(), 1)
    : mondayOf(today);
  if (nextStart > currentStart) return;
  state.reviewAnchor = localISODate(next);
  loadReview();
}

export async function saveReviewNotes() {
  if (!state.reviewData) return;
  const button = $("#reviewSave");
  button.disabled = true;
  try {
    const notes = {
      highlights: $("#reviewHighlights").value,
      issues: $("#reviewIssues").value,
      next: $("#reviewNext").value,
      notes: $("#reviewNote").value,
    };
    const result = await postJSON("/api/summary-notes", {
      period: state.reviewPeriod,
      day: state.reviewAnchor || state.selectedDay,
      notes,
    });
    if (state.reviewData) state.reviewData.notes = result.notes || notes;
    showToast(reviewUi().saved);
  } catch (error) {
    showToast(reviewUi().saveFailed);
  } finally {
    button.disabled = false;
  }
}

export function reviewMarkdown(summary) {
  const ui = reviewUi();
  const lang = reviewLang();
  const data = summary.summary;
  const notes = {
    highlights: $("#reviewHighlights").value.trim(),
    issues: $("#reviewIssues").value.trim(),
    next: $("#reviewNext").value.trim(),
    notes: $("#reviewNote").value.trim(),
  };
  const prompt = lang === "en"
    ? "You are my time-review assistant. Based only on the aggregated data below, write a concise period review with: 1) an overview and changes, 2) 2–3 highlights, 3) what to improve and concrete next steps. Do not invent data, apps, or events. Reply in English."
    : lang === "ja"
    ? "あなたは私の時間レビュー補助です。以下の集計データだけをもとに、1) 概要と変化、2) 重要なハイライト2〜3点、3) 改善点と次の具体的な行動、を含む簡潔な期間レビューを書いてください。データにないアプリや出来事を捏造しないでください。日本語で回答してください。"
    : "你是我的时间使用复盘助手。请只根据下面的聚合数据，写一份简洁的阶段总结，包含：1）本期概况与变化；2）2–3 个最值得关注的亮点；3）可以改进的地方和具体的下一步建议。不要编造数据、应用或事件。用中文回答。";
  const lines = [];
  lines.push(`# ${ui.notes} · ${ui.total}`);
  lines.push("");
  lines.push(prompt);
  lines.push("");
  lines.push(`## ${ui.total}`);
  lines.push(`- Period: ${summary.start_day} – ${addDays(summary.end_day, -1)} (${reviewRangeText(summary)})`);
  lines.push(`- ${ui.total}: ${reviewDuration(data.active_seconds)}`);
  lines.push(`- ${ui.average}: ${reviewDuration(data.daily_average_seconds)}`);
  lines.push(`- ${ui.focus}: ${data.focus_ratio}%`);
  lines.push(`- ${ui.appCount}: ${data.app_count}`);
  lines.push(`- ${ui.switches}: ${data.switches}`);
  lines.push(`- ${ui.longest}: ${reviewDuration(data.longest_seconds)}`);
  lines.push(`- ${ui.peak}: ${data.peak_day ? `${String(data.peak_hour).padStart(2, "0")}:00` : "—"}`);
  lines.push("");
  lines.push(`## ${ui.categories}`);
  summary.categories.forEach((row) => {
    if (row.seconds > 0) lines.push(`- ${reviewCategoryName(row.key)}: ${reviewDuration(row.seconds)} (${row.percent}%)`);
  });
  lines.push("");
  lines.push(`## ${ui.apps}`);
  summary.apps.slice(0, 10).forEach((app) => {
    lines.push(`- ${displayAppName(app.name)}: ${reviewDuration(app.seconds)} (${app.percent}%)`);
  });
  lines.push("");
  lines.push(`## ${ui.insights}`);
  buildReviewInsights(summary).forEach((item) => lines.push(`- ${item.text}`));
  lines.push("");
  lines.push("## " + (lang === "en" ? "Daily usage" : lang === "ja" ? "日別使用時間" : "每日使用"));
  summary.daily.forEach((day) => {
    const dayName = reviewWeekdayName(day.weekday);
    lines.push(`- ${day.date} ${dayName}: ${reviewDuration(day.active_seconds)}${day.top_app ? ` · ${displayAppName(day.top_app)}` : ""}`);
  });
  lines.push("");
  lines.push(`## ${ui.notes}`);
  if (notes.highlights) lines.push(`### ${ui.highlights}\n${notes.highlights}`);
  if (notes.issues) lines.push(`### ${ui.issues}\n${notes.issues}`);
  if (notes.next) lines.push(`### ${ui.next}\n${notes.next}`);
  if (notes.notes) lines.push(`### ${ui.freeNotes}\n${notes.notes}`);
  return lines.join("\n");
}

export function downloadReviewText(filename, content) {
  const blob = new Blob(["\ufeff" + content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  showToast(reviewUi().exported);
}

export async function exportReviewAI() {
  if (!state.reviewData) return;
  const summary = state.reviewData;
  const content = reviewMarkdown(summary);
  const filename = `nookhour-ai-${state.reviewPeriod}-${summary.start_day}.md`;

  // Chromium/WebView2 native Save As dialog: the user chooses the exact path.
  if (typeof window.showSaveFilePicker === "function") {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: "Markdown", accept: { "text/markdown": [".md"] } }],
      });
      const writable = await handle.createWritable();
      await writable.write("\ufeff" + content);
      await writable.close();
      showToast(reviewUi().savedTo.replace("{path}", handle.name));
      return;
    } catch (error) {
      if (error && error.name === "AbortError") return;
      // Fall through to the local server dialog / browser download.
    }
  }

  try {
    const result = await postJSON("/api/save-file", { filename, content });
    if (result.ok) {
      showToast(reviewUi().savedTo.replace("{path}", result.path));
      return;
    }
    if (result.canceled) return;
  } catch (error) {
    // Browser-only mode or a failed native dialog: use the browser download path.
  }
  downloadReviewText(filename, content);
}
