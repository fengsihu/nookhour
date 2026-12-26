// 由 web/app.js 自动拆分（原行区间：4050-4142）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { postJSON } from "./api.js";
import { $, showToast } from "./dom.js";
import { LOW_MEMORY_START, state } from "./state.js";

// --------------------------------------------------------------- background
export function applyBackground(background) {
  state.background = background || { url: null };
  const lowMemory = LOW_MEMORY_START || state.data?.settings?.low_memory_mode === true;
  const url = background
    ? lowMemory
      ? background.low_url || background.url
      : background.url
    : null;
  document.body.classList.toggle("has-custom-bg", Boolean(url));
  if (url) {
    document.body.style.setProperty("--custom-bg-image", `url("${url}")`);
  } else {
    document.body.style.removeProperty("--custom-bg-image");
  }
  const preview = $("#bgPreview");
  if (preview) {
    preview.hidden = !url;
    preview.style.backgroundImage = url ? `url("${url}")` : "";
  }
  const reset = $("#resetBgBtn");
  if (reset) reset.hidden = !url;
}

export function imageToBackgroundData(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("not an image"));
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      reject(new Error("too large"));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const maxSide = 2560;
        const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#f7f4eb";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.87));
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("could not decode image"));
    };
    image.src = objectUrl;
  });
}

export async function applyChosenBackground(file) {
  if (!file) return;
  const button = $("#chooseBgBtn");
  button.disabled = true;
  const oldText = button.textContent;
  button.textContent = "处理中…";
  try {
    const dataUrl = await imageToBackgroundData(file);
    const result = await postJSON("/api/background", { image: dataUrl });
    applyBackground(result.background);
    if (state.data) state.data.background = result.background;
    showToast("背景已更换");
  } catch (error) {
    showToast(error.message === "too large" ? "图片太大了，请选择 20MB 以内的图片" : "图片处理失败，请换一张试试");
  } finally {
    button.disabled = false;
    button.textContent = oldText;
    $("#bgFileInput").value = "";
  }
}

export async function resetBackground() {
  try {
    const result = await postJSON("/api/background", { action: "remove" });
    applyBackground(result.background);
    if (state.data) state.data.background = result.background;
    showToast("已恢复默认背景");
  } catch (error) {
    showToast("恢复默认背景失败");
  }
}
