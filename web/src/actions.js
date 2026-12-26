// 由 web/app.js 自动拆分（原行区间：3180-3202,5320-5328）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load, postJSON } from "./api.js";
import { $, showToast } from "./dom.js";
import { state } from "./state.js";

// ------------------------------------------------------------------ actions
export async function toggleTracking() {
  const live = state.data?.live || {};
  const shouldResume = state.dead ? false : (live.status === "paused");
  const button = $("#pauseBtn");
  button.disabled = true;
  try {
    await postJSON("/api/track", { action: shouldResume ? "resume" : "pause" });
    await load({ silent: true });
    showToast(shouldResume ? "已继续记录" : "记录已暂停");
  } catch (error) {
    showToast("操作没有成功，请稍后重试");
  } finally {
    button.disabled = false;
  }
}

export function changePeriod(period) {
  if (state.period === period) return;
  state.period = period;
  localStorage.setItem("timetrace.period", period);
  load();
}

export async function pauseFor(minutes) {
  try {
    await postJSON("/api/track", { action: "pause_for", minutes });
    await load({ silent: true });
    showToast(`已暂停记录 ${minutes} 分钟`);
  } catch (error) {
    showToast("暂停失败，请稍后重试");
  }
}
