// 由 web/app.js 自动拆分（原行区间：391-489）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { $, esc, glyphFor } from "./dom.js";
import { state } from "./state.js";

export const SIMPLE_ICON_PATHS = {
  browser: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.3 3.6 8.5s-1.2 6.1-3.6 8.5M12 3.5C9.6 5.9 8.4 8.8 8.4 12s1.2 6.1 3.6 8.5"/>',
  chat: '<path d="M4.5 5.5h15v10h-9l-4 3v-3h-2z"/><path d="M8 9.5h8M8 12.5h5"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.2 6.5 7.8 6 7.8-6"/>',
  document: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5V8h4M9 12h6M9 15.5h6"/>',
  spreadsheet: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M4 14.5h16M10 4v16M15 4v16"/>',
  slides: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="M12 16.5V20M8 20h8M10 8.5l4.5 2.5-4.5 2.5z"/>',
  code: '<path d="m9 7-5 5 5 5M15 7l5 5-5 5"/>',
  terminal: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/>',
  design: '<path d="M12 3.5 19 7l-2 9-5 3-5-3-2-9z"/><path d="M12 7.5v8M8.5 11h7"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="8.5" cy="9" r="1.6"/><path d="m5 17 5-5 3 3 2-2 4 4"/>',
  video: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
  music: '<path d="M9 18V6l9-2v12"/><circle cx="6.8" cy="18" r="2.2"/><circle cx="15.8" cy="16" r="2.2"/>',
  game: '<path d="M7 8h10a4 4 0 0 1 3.6 5.8l-1.3 2.4a2.2 2.2 0 0 1-3.4.6L14 15h-4l-1.9 1.8a2.2 2.2 0 0 1-3.4-.6l-1.3-2.4A4 4 0 0 1 7 8Z"/><path d="M8 11v3M6.5 12.5h3M15.5 11.5h.1M17.5 13.5h.1"/>',
  meeting: '<rect x="3.5" y="6" width="12" height="12" rx="2"/><path d="m15.5 10 5-3v10l-5-3z"/>',
  notes: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  folder: '<path d="M3.5 7.5h6l1.7 2h9.3v8.5h-17z"/><path d="M3.5 7.5V5.2h6l1.7 2.3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9 18 18M18 6l-2.1 2.1M8.1 15.9 6 18"/>',
  ai: '<path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"/><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  security: '<path d="M12 3.5 19 6v5.2c0 4-2.7 6.6-7 8.3-4.3-1.7-7-4.3-7-8.3V6z"/><path d="m9 12 2 2 4-4"/>',
  download: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M4 18.5h16"/>',
  cloud: '<path d="M7 18.5h10a3.5 3.5 0 0 0 .5-7 5.5 5.5 0 0 0-10.6-1.2A4.2 4.2 0 0 0 7 18.5Z"/>',
  social: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.4-3.2 2.4-5 5.5-5s5.1 1.8 5.5 5M16 5.7a3 3 0 0 1 0 5.6M17 14.2c2.2.4 3.4 2 3.7 4.3"/>',
  work: '<rect x="3.5" y="7" width="17" height="12.5" rx="2"/><path d="M8.5 7V4.5h7V7M3.5 12h17M10 12v2h4v-2"/>',
  study: '<path d="M4 5.5h7v15H4zM13 5.5h7v15h-7z"/><path d="M7.5 9h.1M16.5 9h.1"/>',
  entertainment: '<path d="m12 3 2.1 5.4L20 10l-5.9 1.6L12 17l-2.1-5.4L4 10l5.9-1.6z"/>',
  time: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  app: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
};
export const APP_ICON_ALIASES = {
  browser: ["google chrome", "chrome", "microsoft edge", "msedge", "edge", "mozilla firefox", "firefox", "brave", "opera", "vivaldi", "safari", "arc", "chromium", "360浏览器", "360安全浏览器", "qq浏览器", "搜狗浏览器", "夸克浏览器"],
  chat: ["wechat", "weixin", "微信", "qq", "tim", "telegram", "whatsapp", "discord", "slack", "dingtalk", "钉钉", "飞书", "feishu", "lark", "line", "signal", "skype", "messenger", "企业微信", "wecom", "teams"],
  mail: ["outlook", "microsoft outlook", "foxmail", "thunderbird", "邮箱", "mail", "gmail"],
  document: ["microsoft word", "winword", "word", "wps office", "wps文字", "wps", "pages", "typora", "语雀", "石墨文档", "feishu docs"],
  spreadsheet: ["microsoft excel", "excel", "wps表格", "numbers", "google sheets", "airtable"],
  slides: ["microsoft powerpoint", "powerpoint", "powerpnt", "wps演示", "keynote"],
  code: ["visual studio code", "vscode", "codium", "cursor", "visual studio", "devenv", "intellij idea", "intellij", "pycharm", "webstorm", "goland", "clion", "rider", "android studio", "sublime text", "sublime", "atom", "neovim", "vim", "emacs", "xcode", "eclipse", "zed", "trae", "windsurf", "github desktop", "notepad++", "git bash"],
  terminal: ["windows terminal", "terminal", "powershell", "cmd", "command prompt", "iterm", "warp", "alacritty", "hyper", "mobaxterm", "xshell", "putty", "tabby"],
  design: ["figma", "sketch", "adobe xd", "photoshop", "illustrator", "indesign", "affinity", "canva", "krita", "paint.net", "paintman", "clip studio", "blender", "autocad", "rhino", "3ds max", "maya", "zbrush", "procreate", "paint"],
  image: ["photos", "imageglass", "honeyview", "irfanview", "snipaste", "截图", "截图工具", "screenshot", "snipping tool", "截图工具", "画图"],
  video: ["vlc", "potplayer", "mpc-hc", "iina", "quicktime", "premiere", "davinci", "after effects", "capcut", "剪映", "bilibili", "哔哩哔哩", "youtube", "netflix", "爱奇艺", "腾讯视频", "优酷"],
  music: ["spotify", "apple music", "netease", "网易云音乐", "qq音乐", "foobar", "musicbee", "aimp", "audacity", "fl studio", "ableton", "reaper"],
  game: ["steam", "epic games", "epicgameslauncher", "battle.net", "riot client", "league of legends", "valorant", "minecraft", "genshin", "原神", "崩坏", "xbox", "ubisoft", "ea app", "civilization", "counter-strike", "counter strike", "dota", "world of warcraft", "fortnite", "apex legends", "pubg", "elden ring", "baldurs gate", "stardew valley", "the sims", "sims 4", "hearthstone", "overwatch", "diablo", "starfield", "cyberpunk 2077", "red dead redemption", "grand theft auto", "gta"],
  meeting: ["zoom", "google meet", "webex", "tencent meeting", "腾讯会议", "feishu meeting", "飞书会议"],
  notes: ["notion", "obsidian", "onenote", "evernote", "印象笔记", "logseq", "roam research", "craft", "bear", "flomo", "笔记", "xmind", "notepad", "记事本"],
  folder: ["file explorer", "explorer", "文件资源管理器", "finder", "total commander", "everything", "directory opus"],
  system: ["settings", "设置", "control panel", "控制面板", "task manager", "任务管理器", "windows security", "computer management", "system settings", "calculator", "计算器", "todesk", "teamviewer", "anydesk", "rustdesk"],
  ai: ["chatgpt", "openai", "claude", "deepseek", "copilot", "gemini", "perplexity", "ollama", "lm studio", "mistral", "hugging face", "poe", "kimi", "通义", "文心一言", "豆包"],
  security: ["keepass", "bitwarden", "1password", "lastpass", "nordvpn", "protonvpn", "malwarebytes", "火绒", "360安全", "security"],
  download: ["internet download manager", "idm", "qbittorrent", "transmission", "迅雷", "thunder", "motrix", "free download manager"],
  cloud: ["dropbox", "google drive", "onedrive", "icloud", "baidu netdisk", "百度网盘", "阿里云盘", "夸克网盘", "mega", "box"],
  social: ["weibo", "微博", "twitter", "facebook", "instagram", "tiktok", "抖音", "小红书", "reddit", "linkedin"],
  time: ["时隅", "时迹", "nookhour", "timetrace"],
};
export function normalizeIconKey(value) {
  return String(value || "").toLowerCase().replace(/\.exe$/, "").replace(/[^\p{L}\p{N}]+/gu, "");
}
export const APP_ICON_LOOKUP = Object.entries(APP_ICON_ALIASES)
  .flatMap(([type, aliases]) => aliases.map((alias) => [normalizeIconKey(alias), type]))
  .filter(([alias]) => alias)
  .sort((a, b) => b[0].length - a[0].length);
export function simpleIconTypeFor(app) {
  const key = normalizeIconKey(app);
  if (!key) return "";
  const exact = APP_ICON_LOOKUP.find(([alias]) => key === alias);
  if (exact) return exact[1];
  for (const [alias, type] of APP_ICON_LOOKUP) {
    const cjk = /[^\x00-\x7F]/.test(alias);
    if (alias.length >= (cjk ? 2 : 4) && key.includes(alias)) return type;
  }
  return "";
}
export function currentAppIconStyle() {
  return state.data?.settings?.app_icon_style === "native" ? "native" : "simple";
}
export function appIconStyleFor(name) {
  const overrides = state.data?.settings?.app_icon_styles || {};
  const override = overrides[name];
  if (override === "simple" || override === "native" || override === "custom") return override;
  return currentAppIconStyle();
}
export function appIconMarkup(app, style = null) {
  const name = typeof app === "string" ? app : app?.name || "";
  const resolved = style === "simple" || style === "native" || style === "custom" ? style : appIconStyleFor(name);
  const letter = `<span class="app-icon-letter">${esc(glyphFor(name))}</span>`;
  if (resolved === "custom") {
    return `<span class="app-custom-icon">${letter}
      <img class="app-custom-img" src="/api/app-custom-icon?app=${encodeURIComponent(name)}" alt="" loading="lazy"
        onload="this.previousElementSibling.hidden=true" onerror="this.hidden=true"></span>`;
  }
  if (resolved === "native") {
    return `<span class="app-native-icon">${letter}
      <img class="app-native-img" src="/api/app-icon?app=${encodeURIComponent(name)}" alt="" loading="lazy"
        onload="this.previousElementSibling.hidden=true" onerror="this.hidden=true"></span>`;
  }
  const type = simpleIconTypeFor(name);
  if (!type || !SIMPLE_ICON_PATHS[type]) return letter;
  return `<span class="app-simple-icon"><svg viewBox="0 0 24 24" aria-hidden="true">${SIMPLE_ICON_PATHS[type]}</svg></span>`;
}
