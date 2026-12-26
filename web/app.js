(() => {
  // src/state.js
  var params = new URLSearchParams(window.location.search);
  var LOW_MEMORY_START = params.get("low_memory") === "1";
  var requestedDay = /^\d{4}-\d{2}-\d{2}$/.test(params.get("day") || "") ? params.get("day") : null;
  var requestedPeriod = params.get("period") === "week" ? "week" : params.get("period") === "today" ? "today" : null;
  var API_TOKEN = (() => {
    try {
      const stored = sessionStorage.getItem("timenook.token");
      if (stored) return stored;
    } catch (error) {
    }
    return params.get("token") || "1";
  })();
  if (API_TOKEN !== "1") {
    try {
      sessionStorage.setItem("timenook.token", API_TOKEN);
    } catch (error) {
    }
  }
  var state = {
    period: requestedPeriod || (localStorage.getItem("timetrace.period") === "week" ? "week" : "today"),
    selectedDay: requestedDay || localISODate(/* @__PURE__ */ new Date()),
    today: localISODate(/* @__PURE__ */ new Date()),
    data: null,
    expandedRanking: false,
    loading: false,
    dead: false,
    modalOpen: false,
    liveBase: 0,
    liveAt: 0,
    timer: null,
    clockTimer: null,
    toastTimer: null,
    lastFocus: null,
    calendarYear: Number(params.get("year")) || (/* @__PURE__ */ new Date()).getFullYear(),
    calendarData: null,
    calendarLoading: false,
    background: null,
    bootTimer: null,
    bootPreludeTimer: null,
    initialDataLoaded: false,
    appearanceTimer: null,
    themeColor: "#355f4d",
    themeMode: "light",
    themeGradient: "",
    fontScale: 100,
    fontScaleSmall: 100,
    fontScaleBody: 100,
    fontScaleLarge: 100,
    bootQuoteIndex: -1,
    settingsTab: "general",
    diagnosticsRange: 300,
    diagnosticsTimer: null,
    diagnosticsData: null,
    privacyShown: false,
    privacyReference: false,
    timelineZoom: 1,
    hoveredRankApp: null,
    hoveredRecentId: null,
    hoveredRecentApp: null,
    hoveredRecentDate: null,
    appColorTarget: null,
    trendData: null,
    trendLoaded: false,
    trendFailed: false,
    weekView: "bars",
    weekLineHidden: /* @__PURE__ */ new Set(),
    weekLineInitialized: false,
    weekLineWeek: "",
    renameApp: "",
    renameAppId: "",
    identityTarget: null,
    tourActive: false,
    tourIndex: 0,
    tourSteps: [],
    expandedChart: null,
    chartPlaceholder: null,
    candleDays: 14,
    candleMetric: "intensity",
    candleMode: "intraday",
    intradayStyle: "line",
    intradayData: null,
    intradayDay: "",
    intradayLoading: false,
    intradayRequest: 0,
    candleData: null,
    candleSeries: null,
    candleDay: "",
    candleLoading: false,
    candleRequest: 0,
    pickerYear: null,
    pickerMonth: null,
    reviewPeriod: "week",
    reviewAnchor: null,
    reviewData: null,
    reviewLoading: false,
    rankPercentMode: "active",
    rankSearch: "",
    rankCategory: "all",
    shortcuts: {},
    shortcutCapture: null,
    undoToken: "",
    commandIndex: 0,
    goals: [],
    appUsageLoaded: false
  };

  // src/native.js
  async function windowAction(action) {
    if (action === "close" || action === "drag" || action === "menu") {
      try {
        await fetch("/api/window-action", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Timenook": API_TOKEN },
          body: JSON.stringify({ action }),
          keepalive: true
        });
      } catch (error) {
      }
      return;
    }
    try {
      const result = await postJSON("/api/window-action", { action });
      if (result.supported === false) showToast("\u5F53\u524D\u8FD0\u884C\u65B9\u5F0F\u4E0D\u652F\u6301\u7A97\u53E3\u63A7\u5236");
    } catch (error) {
      showToast("\u7A97\u53E3\u64CD\u4F5C\u5931\u8D25");
    }
  }
  function setNativeChromeHover(zone) {
    document.querySelectorAll("[data-window-action]").forEach((button) => {
      button.classList.toggle("native-hover", Boolean(zone) && button.dataset.windowAction === zone);
    });
  }
  window.setNativeChromeHover = setNativeChromeHover;
  window.reportNativeChromeMetrics = reportNativeChromeMetrics;
  function reportNativeChromeMetrics() {
    if (!document.documentElement.classList.contains("desktop-shell")) return;
    clearTimeout(state.nativeMetricsTimer);
    state.nativeMetricsTimer = setTimeout(() => {
      const rect = (element) => {
        if (!element) return [0, 0, 0, 0];
        const box = element.getBoundingClientRect();
        return [box.left, box.top, box.right, box.bottom];
      };
      const drag = rect($("#windowChromeDrag"));
      const min = rect($('[data-window-action="minimize"]'));
      const max = rect($('[data-window-action="maximize"]'));
      const close = rect($('[data-window-action="close"]'));
      const topbarElement = $(".topbar");
      const topActions = $(".top-actions");
      let drag2 = [0, 0, 0, 0];
      if (topbarElement && topActions) {
        const bar = topbarElement.getBoundingClientRect();
        const actions = topActions.getBoundingClientRect();
        const right = Math.min(bar.right, actions.left - 12);
        if (right > bar.left + 80 && bar.height > 24) {
          drag2 = [bar.left, bar.top, right, bar.bottom];
        }
      }
      const chrome = $("#windowChrome");
      const topbarHeight = chrome ? chrome.getBoundingClientRect().height : 42;
      const payload = {
        topbarHeight,
        // CSS pixels are converted to physical WebView2 client pixels.
        scale: window.devicePixelRatio || 1,
        drag,
        drag2,
        min,
        max,
        close
      };
      const signature = JSON.stringify(payload);
      if (signature === state.nativeMetricsSignature) return;
      state.nativeMetricsSignature = signature;
      postJSON("/api/window-metrics", payload).catch(() => {
      });
    }, 80);
  }
  function beginWindowDrag(event) {
    if (event.button !== 0) return;
    const dpr = window.devicePixelRatio || 1;
    const startX = event.screenX * dpr;
    const startY = event.screenY * dpr;
    let started = false;
    let frame = 0;
    let last = { x: startX, y: startY };
    const send = (phase, x, y) => fetch("/api/window-move", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Timenook": API_TOKEN },
      body: JSON.stringify({ phase, x: Math.round(x), y: Math.round(y) }),
      keepalive: true
    }).catch(() => {
    });
    const cleanup = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    const onMove = (moveEvent) => {
      last = { x: moveEvent.screenX * dpr, y: moveEvent.screenY * dpr };
      if (!started) {
        if (Math.hypot(last.x - startX, last.y - startY) < 4) return;
        started = true;
        send("start", startX, startY);
      }
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        send("move", last.x, last.y);
      });
    };
    const onUp = () => {
      cleanup();
      if (frame) cancelAnimationFrame(frame);
      if (started) send("end", last.x, last.y);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }
  function beginWindowResize(event) {
    const edge = event.currentTarget?.dataset.resize;
    if (!edge) return;
    event.preventDefault();
    event.stopPropagation();
    const dpr = window.devicePixelRatio || 1;
    const send = (phase, x, y) => fetch("/api/window-resize", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Timenook": API_TOKEN },
      body: JSON.stringify({ edge, phase, x: Math.round(x), y: Math.round(y) }),
      keepalive: true
    }).catch(() => {
    });
    send("start", event.screenX * dpr, event.screenY * dpr);
    document.body.classList.add("window-resizing");
    let frame = 0;
    let last = { x: event.screenX * dpr, y: event.screenY * dpr };
    const onMove = (moveEvent) => {
      last = { x: moveEvent.screenX * dpr, y: moveEvent.screenY * dpr };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        send("move", last.x, last.y);
      });
    };
    const onUp = () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.classList.remove("window-resizing");
      send("end", last.x, last.y);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }

  // src/texts.js
  var APP_CHANGELOG = [
    {
      version: "1.6.0",
      date: "2026-12-01",
      title: "\u66F4\u540D\u4E3A Nookhour",
      changes: [
        "\u82F1\u6587\u540D\u7531 Timenook \u6539\u4E3A Nookhour\uFF0C\u4E2D\u6587\u540D\u300C\u65F6\u9685\u300D\u4E0D\u53D8",
        "\u7A97\u53E3\u6807\u9898\u3001\u6258\u76D8\u63D0\u793A\u3001\u901A\u77E5\u3001\u5BFC\u51FA\u6587\u4EF6\u540D\u3001\u5B89\u88C5\u5305\u540D\u540C\u6B65\u66F4\u65B0",
        "\u517C\u5BB9\u4FDD\u7559\uFF1A\u8BF7\u6C42\u5934 X-Timenook\u3001\u6D4F\u89C8\u5668\u504F\u597D\u952E timenook.*\u3001\u81EA\u542F\u6CE8\u518C\u8868\u503C TimeTrace\u3001\u6570\u636E\u5E93 timetrace.db \u5747\u4E0D\u6539\u540D\uFF0C\u5347\u7EA7\u540E\u8BBE\u7F6E\u4E0E\u8BB0\u5F55\u4E0D\u53D7\u5F71\u54CD",
        "\u5B89\u88C5\u76EE\u5F55\u9ED8\u8BA4\u6539\u4E3A %LOCALAPPDATA%\\Programs\\Nookhour\uFF1B\u5DF2\u5B89\u88C5\u7528\u6237\u7EE7\u7EED\u4F7F\u7528\u539F\u76EE\u5F55\uFF0C\u6570\u636E\u539F\u5730\u4FDD\u7559",
        "\u65E7\u7248\u672C\u5907\u4EFD\u6587\u4EF6\u4ECD\u53EF\u5BFC\u5165\uFF08\u540C\u65F6\u63A5\u53D7 timenook / nookhour / timetrace \u4E09\u79CD\u6807\u8BC6\uFF09"
      ]
    },
    {
      version: "1.5.2",
      date: "2026-11-28",
      title: "\u7A33\u5B9A\u5E94\u7528\u8EAB\u4EFD\u4E0E\u8D8B\u52BF\u8303\u56F4",
      changes: [
        "\u5E94\u7528\u8BB0\u5F55\u65B0\u589E\u7A33\u5B9A app_id\uFF1A\u540C\u4E00\u4E2A\u8F6F\u4EF6\u6362\u8FC7\u663E\u793A\u540D\u4E5F\u53EA\u7B97\u4E00\u6761\uFF0C\u6539\u540D\u53EA\u6539\u663E\u793A\u3001\u4E0D\u52A8\u5386\u53F2",
        "\u65E7\u6570\u636E\u81EA\u52A8\u8FC1\u79FB\uFF1A\u6309\u8FDB\u7A0B\u56DE\u586B app_id\uFF0C\u5E76\u628A\u6CA1\u6709\u8FDB\u7A0B\u4FE1\u606F\u7684\u9057\u7559\u540D\u5B57\u4E00\u6B21\u6027\u5E76\u5165\uFF08\u8FC1\u79FB\u524D\u81EA\u52A8\u6574\u5E93\u5907\u4EFD\uFF09",
        "\u5E94\u7528\u65F6\u957F\u8868\u652F\u6301\u6309 app_id \u5408\u5E76\u4E0E\u6279\u91CF\u5220\u9664\uFF0C\u5408\u5E76\u4F1A\u771F\u6B63\u5E76\u5165\u540C\u4E00\u6761\u7EDF\u8BA1",
        "\u65B0\u589E 15 \u5929 / 1 \u4E2A\u6708 / 3 \u4E2A\u6708 / 6 \u4E2A\u6708 \u56DB\u6863\u8D8B\u52BF\u8303\u56F4\u5207\u6362\uFF0C\u9009\u62E9\u4F1A\u8BB0\u4F4F",
        "\u8D8B\u52BF\u8865\u5145\u300C\u8F83\u4E0A\u4E00\u7B49\u957F\u5468\u671F\u300D\u7684\u4E13\u6CE8\u5360\u6BD4\u5BF9\u6BD4\uFF0C\u5E76\u4FEE\u6B63\u5206\u6876\u91CD\u53E0\u5BFC\u81F4\u7684\u65F6\u957F\u865A\u9AD8",
        "\u4FEE\u590D\u9762\u677F\u5E76\u53D1\u542F\u52A8\u65F6\u8BF7\u6C42\u88AB\u62D2\u5BFC\u81F4\u300C\u8D8B\u52BF\u6570\u636E\u8BFB\u53D6\u5931\u8D25\u300D\u7684\u95EE\u9898\uFF0C\u5931\u8D25\u540E\u53EF\u76F4\u63A5\u70B9\u51FB\u91CD\u8BD5",
        "\u5E94\u7528\u65F6\u957F\u8868\u7684\u6570\u5B57\u5217\u4E0E\u8868\u5934\u5BF9\u9F50\uFF0C\u5C55\u5F00/\u6536\u8D77\u4E0D\u518D\u4E22\u5931\u52FE\u9009",
        "\u4ECE\u603B\u89C8\u70B9\u300C\u5E94\u7528\u65F6\u957F\u300D\u4F1A\u5148\u6E32\u67D3\u518D\u6EDA\u52A8\u5230\u5BF9\u5E94\u533A\u57DF"
      ]
    },
    {
      version: "1.5",
      date: "2026-11-16",
      title: "\u53EF\u4FE1\u5EA6\u4E0E\u4F53\u9A8C\u6253\u78E8",
      changes: [
        "\u5E94\u7528\u663E\u793A\u540D\u5728\u6392\u884C\u3001\u65E5\u5386\u3001\u590D\u76D8\u3001\u6B64\u523B\u5361\u7247\u7B49\u4F4D\u7F6E\u7EDF\u4E00\u540C\u6B65\uFF0C\u5E76\u53EF\u67E5\u770B\u539F\u59CB\u8BC6\u522B\u540D",
        "\u5E94\u7528\u7528\u65F6\u6392\u884C\u65B0\u589E\u201C\u5360\u4F7F\u7528 / \u5360\u5168\u5929\u201D\u53E3\u5F84\u5207\u6362\uFF0C\u767E\u5206\u6BD4\u8BF4\u660E\u66F4\u660E\u786E",
        "\u5B8C\u6574\u5907\u4EFD JSON\u3001SQLite \u548C CSV \u6539\u4E3A\u53E6\u5B58\u4E3A\u5BF9\u8BDD\u6846\uFF0C\u5E76\u63D0\u793A\u5B9E\u9645\u4FDD\u5B58\u8DEF\u5F84",
        "\u8BBE\u7F6E\u6570\u636E\u9875\u65B0\u589E\u6570\u636E\u72B6\u6001\u5361\u3001\u7ACB\u5373\u5907\u4EFD\u548C\u6253\u5F00\u5907\u4EFD\u6587\u4EF6\u5939",
        "\u5907\u4EFD\u3001\u6062\u590D\u3001\u6E05\u9664\u3001\u4FDD\u5B58\u7B49\u64CD\u4F5C\u589E\u52A0\u8FDB\u884C\u4E2D\u72B6\u6001\u548C\u5177\u4F53\u5931\u8D25\u539F\u56E0",
        "\u8BBE\u7F6E\u4FEE\u6539\u672A\u4FDD\u5B58\u65F6\u663E\u793A\u63D0\u793A\uFF0C\u5173\u95ED\u524D\u786E\u8BA4\u653E\u5F03\u6216\u7EE7\u7EED\u7F16\u8F91",
        "\u542F\u52A8\u52A8\u753B\u98CE\u683C\u66F4\u540D\u4E3A\u201C\u51E0\u4F55\u201D\uFF0C\u542F\u52A8\u7ED3\u675F\u540E\u65B0\u589E\u4FA7\u680F\u4E0E\u5361\u7247\u9519\u5CF0\u5165\u573A\u52A8\u753B",
        "\u5F00\u673A\u81EA\u542F\u6307\u5411\u5931\u6548\u8DEF\u5F84\u65F6\u81EA\u52A8\u4FEE\u590D\u4E3A\u5F53\u524D\u5B89\u88C5\u4F4D\u7F6E",
        "\u5173\u95ED\u7A97\u53E3\u884C\u4E3A\u53EF\u914D\u7F6E\uFF08\u6258\u76D8/\u76F4\u63A5\u9000\u51FA/\u6BCF\u6B21\u8BE2\u95EE\uFF09\uFF0C\u9996\u6B21\u5173\u95ED\u63D0\u793A\u4ECD\u5728\u6258\u76D8\u8BB0\u5F55",
        "\u6258\u76D8\u83DC\u5355\u65B0\u589E\u8BBE\u7F6E\u5165\u53E3",
        "\u5E94\u7528\u6392\u884C\u652F\u6301\u6309\u540D\u79F0\u3001\u539F\u59CB\u8FDB\u7A0B\u540D\u641C\u7D22\u548C\u6309\u5206\u7C7B\u7B5B\u9009",
        "\u65B0\u589E\u72EC\u7ACB\u5FEB\u6377\u952E\u8BBE\u7F6E\u9875\uFF0C\u53EF\u81EA\u5B9A\u4E49\u5FEB\u6377\u952E\u5E76\u6062\u590D\u9ED8\u8BA4",
        "\u65F6\u95F4\u7EBF\u7F16\u8F91\u652F\u6301 3\u201332 \u6B65\u53EF\u914D\u7F6E\u64A4\u9500\uFF0C\u64A4\u9500\u52A8\u4F5C\u4E5F\u53EF\u81EA\u5B9A\u4E49\u5FEB\u6377\u952E",
        "\u65B0\u589E Ctrl+K \u547D\u4EE4\u9762\u677F\uFF0C\u53EF\u641C\u7D22\u5E94\u7528\u3001\u9875\u9762\u548C\u64CD\u4F5C",
        "\u65B0\u589E\u52A8\u6001\u6548\u679C\u72EC\u7ACB\u5F00\u5173\uFF08\u7CFB\u7EDF/\u5165\u573A/\u542F\u52A8/\u56FE\u8868\uFF09\uFF0C\u53EF\u6309\u9700\u964D\u7EA7",
        "\u65B0\u589E\u6BCF\u65E5/\u6BCF\u5468\u5C0F\u7ED3\u901A\u77E5\uFF0C\u9ED8\u8BA4\u5173\u95ED\uFF0C\u53EF\u8BBE\u7F6E\u53D1\u9001\u65F6\u95F4\u548C\u661F\u671F",
        "\u65B0\u589E\u5E94\u7528/\u5206\u7C7B\u6BCF\u65E5\u76EE\u6807\uFF0C\u8FBE\u5230 80%/100% \u65F6\u6258\u76D8\u63D0\u9192\uFF0C\u5E76\u5728\u6392\u884C\u4E0A\u65B9\u663E\u793A\u8FDB\u5EA6",
        "\u590D\u76D8\u9875\u65B0\u589E\u76EE\u6807\u8FBE\u6210\u5BF9\u6BD4\uFF0C\u663E\u793A\u8FBE\u6807\u5929\u6570\u3001\u65E5\u5747\u4F7F\u7528\u548C\u8D85\u51FA\u65F6\u957F",
        "\u4F18\u5316\u591C\u95F4\u6A21\u5F0F\u4FA7\u8FB9\u680F\u5BF9\u6BD4\u5EA6\uFF0C\u81EA\u5B9A\u4E49\u80CC\u666F\u548C\u4F4E\u900F\u660E\u5EA6\u4E0B\u5BFC\u822A\u6587\u5B57\u66F4\u6E05\u6670",
        "\u964D\u4F4E\u591C\u95F4\u5361\u7247\u548C\u9876\u680F\u7684\u7EAF\u9ED1\u611F\uFF0C\u9762\u677F\u6539\u4E3A\u4E2D\u6027\u7070\uFF0C\u4E0D\u518D\u5E26\u7EFF\u8272\u8C03",
        "\u65B0\u589E\u591C\u95F4\u9762\u677F\u7070\u5EA6\u8C03\u8282\uFF080\u2013100\uFF09\uFF0C0 \u5B8C\u5168\u900F\u660E\uFF0C100 \u5B8C\u5168\u7070\u8272",
        "\u63D0\u5347\u591C\u95F4\u5F00\u5173\u3001\u6682\u505C\u6309\u94AE\u3001\u641C\u7D22\u6846\u548C\u6392\u884C\u5DE5\u5177\u6761\u7684\u6587\u5B57\u4E0E\u56FE\u6807\u5BF9\u6BD4\u5EA6",
        "\u9876\u680F\u6539\u4E3A\u5706\u89D2\u534A\u900F\u660E\u5BB9\u5668\uFF0C\u8FDB\u4E00\u6B65\u63D0\u9AD8\u900F\u660E\u5EA6\u5E76\u9002\u914D\u6D45\u8272\u6A21\u5F0F",
        "\u542F\u52A8\u5148\u663E\u793A\u7EAF\u7070\u753B\u5E03\uFF0C\u518D\u5E73\u6ED1\u6DE1\u5165\u542F\u52A8\u52A8\u753B\uFF1B\u9996\u5C4F\u6570\u636E\u5EF6\u540E\u5230\u52A8\u753B\u7ED3\u675F\u540E\u6E32\u67D3\uFF0C\u51CF\u5C11\u542F\u52A8\u5361\u987F",
        "\u6539\u4E3A\u65E0\u8FB9\u6846\u7A97\u53E3\uFF1A\u4EC5\u4FDD\u7559\u5DE6\u4E0A\u89D2\u56FE\u6807\u548C\u53F3\u4E0A\u89D2\u7A97\u53E3\u63A7\u5236\uFF0C\u542F\u52A8\u52A8\u753B\u671F\u95F4\u5B8C\u5168\u9690\u85CF\u7A97\u53E3\u6761",
        "\u7A97\u53E3\u6761\u5DE6\u4FA7\u4E0E\u4FA7\u8FB9\u680F\u8FDE\u6210\u4E00\u4F53\uFF0C\u6D88\u9664\u9876\u90E8\u7A7A\u7F3A\uFF1B\u53F3\u4E0A\u89D2\u63A7\u5236\u952E\u968F\u4E3B\u9898\u53D8\u8272\u5E76\u8D34\u8FB9",
        "\u65E0\u8FB9\u6846\u7A97\u53E3\u4FDD\u7559\u4E0D\u53EF\u89C1\u7684\u8FB9\u7F18\u548C\u56DB\u89D2\u7F29\u653E\u533A\u57DF\uFF0C\u4ECD\u53EF\u62D6\u52A8\u8FB9\u6846\u8C03\u6574\u5927\u5C0F",
        "\u7A97\u53E3\u62D6\u52A8\u6062\u590D\u8D34\u8FB9\u5438\u9644\u3001\u53CC\u51FB\u6700\u5927\u5316\u548C\u53F3\u952E\u7A97\u53E3\u83DC\u5355",
        "\u6700\u5927\u5316\u6309\u5C4F\u5E55\u5DE5\u4F5C\u533A\u8BA1\u7B97\uFF0C\u4FDD\u7559\u4EFB\u52A1\u680F\uFF0C\u4E0D\u518D\u8986\u76D6\u6574\u5757\u5C4F\u5E55",
        "\u6062\u590D\u4EFB\u52A1\u680F\u6309\u94AE\u7684\u6700\u5C0F\u5316/\u8FD8\u539F\u884C\u4E3A\uFF0C\u70B9\u51FB\u4EFB\u52A1\u680F\u56FE\u6807\u53EF\u6536\u8D77\u7A97\u53E3",
        "\u6258\u76D8\u56FE\u6807\u5DE6\u952E\u6539\u4E3A\u6700\u5C0F\u5316/\u8FD8\u539F\u5207\u6362\uFF0C\u4F7F\u7528\u7CFB\u7EDF\u81EA\u5E26\u7684\u6536\u8D77\u548C\u5C55\u5F00\u52A8\u753B",
        "\u6EDA\u52A8\u65F6\u9876\u680F\u56FA\u5B9A\u5728\u7A97\u53E3\u63A7\u5236\u952E\u4E0B\u65B9\uFF0C\u7A97\u53E3\u63A7\u5236\u952E\u6539\u4E3A\u66F4\u6241\u7684\u8D34\u8FB9\u6837\u5F0F",
        "\u652F\u6301\u8BC6\u522B\u5546\u5E97/UWP \u5E94\u7528\u7A97\u53E3\uFF0CAdobe XD \u7B49\u5E94\u7528\u53EF\u6B63\u5E38\u8BB0\u5F55",
        "\u5168\u5C4F\u5207\u6362\u77ED\u6682\u65E0\u524D\u53F0\u65F6\u4FDD\u7559\u5F53\u524D\u5E94\u7528\uFF1B\u8BC6\u522B UAC/\u9501\u5C4F\u5B89\u5168\u684C\u9762\u5E76\u5355\u72EC\u6807\u8BB0",
        "\u65B0\u589E\u8FFD\u8E2A\u8BCA\u65AD\uFF1A\u5B9E\u65F6\u5224\u5B9A\u3001\u6EDA\u52A8\u9ED1\u5323\u5B50\u3001\u5386\u53F2\u67E5\u8BE2\u4E0E\u4E00\u952E\u8BCA\u65AD\u5305",
        "\u8BBE\u7F6E\u65B0\u589E\u4F4E\u5185\u5B58\u6A21\u5F0F\uFF1A\u5173\u95ED\u786C\u4EF6\u52A0\u901F\u3001\u5168\u90E8\u52A8\u753B\u3001\u6A21\u7CCA\u548C\u542F\u52A8\u97F3\u6548\uFF0C\u91CD\u542F\u540E\u751F\u6548",
        "\u4F4E\u5185\u5B58\u6A21\u5F0F\u8FDB\u4E00\u6B65\u542F\u7528\u4F4E\u5206\u8FA8\u7387\u80CC\u666F\u3001WebView2 \u5185\u5B58\u76EE\u6807\u548C\u66F4\u5C0F\u7684 SQLite \u7F13\u5B58",
        "\u7A97\u53E3\u62D6\u52A8\u3001\u7F29\u653E\u548C Snap Layouts \u6539\u4E3A\u539F\u751F\u547D\u4E2D\u6D4B\u8BD5\uFF0C\u4FDD\u7559\u900F\u660E\u65E0\u8FB9\u6846\u5916\u89C2",
        "\u65B0\u589E\u5E94\u7528\u6307\u7EB9\u5E93\uFF1AXD \u56FA\u5B9A\u6620\u5C04\uFF0C\u672A\u547D\u4E2D\u65F6\u8FDB\u5165\u8F7B\u91CF\u8BC1\u636E\u515C\u5E95",
        "\u8BCA\u65AD\u9875\u65B0\u589E\u201C\u7EA0\u6B63\u8BC6\u522B\u201D\uFF0C\u53EF\u628A\u5F53\u524D\u8FDB\u7A0B\u7ED1\u5B9A\u5230\u81EA\u5B9A\u4E49\u5E94\u7528\u540D",
        "\u5E94\u7528\u8BC6\u522B\u8865\u9F50 Package/AUMID\u3001\u53D1\u5E03\u8005/\u7B7E\u540D\u3001RDP/\u7BA1\u7406\u5458/\u5168\u5C4F\u8BC1\u636E\u4E0E\u7EA0\u6B63\u8BB0\u5F55\u7BA1\u7406",
        "\u7EA0\u6B63\u8BB0\u5F55\u652F\u6301\u67E5\u770B\u3001\u5220\u9664\u548C\u5BFC\u51FA\uFF0C\u53D1\u5E03\u8005/\u7B7E\u540D\u72B6\u6001\u8FDB\u5165\u8BCA\u65AD",
        "\u6BCF\u65E5/\u6BCF\u5468\u63D0\u9192\u652F\u6301\u4E0B\u6B21\u542F\u52A8\u8865\u53D1\uFF1B\u6570\u636E\u9875\u65B0\u589E\u5408\u5E76\u5907\u4EFD\u548C\u68C0\u67E5\u4FEE\u590D",
        "\u8865\u5145\u952E\u76D8\u7126\u70B9\u6837\u5F0F\u3001\u8DF3\u8F6C\u4E3B\u5185\u5BB9\u548C\u5BFC\u822A aria-current \u6807\u8BB0",
        "\u5F00\u542F\u4F4E\u5185\u5B58\u6A21\u5F0F\u65F6\u8BE2\u95EE\u7ACB\u5373\u91CD\u542F\u6216\u7A0D\u540E\u81EA\u884C\u91CD\u542F",
        "\u8BBE\u7F6E\u5E38\u89C4\u9875\u65B0\u589E\u91CD\u542F\u5E94\u7528\u6309\u94AE\uFF0C\u53EF\u5728\u8BBE\u7F6E\u4E2D\u76F4\u63A5\u91CD\u542F\u5F53\u524D\u5B9E\u4F8B",
        "\u8865\u9F50\u754C\u9762\u6587\u6848\u7684\u4E2D\u82F1\u65E5\u7FFB\u8BD1\uFF0C\u5E76\u52A0\u5165\u7FFB\u8BD1\u8986\u76D6\u68C0\u67E5",
        "\u8BBE\u7F6E\u65B0\u589E\u8BE6\u7EC6\u8BF4\u660E\uFF1A\u8BA1\u65F6\u539F\u7406\u3001\u5E94\u7528\u8BC6\u522B\u3001\u9875\u9762\u6307\u6807\u3001\u6570\u636E\u5907\u4EFD\u3001\u9690\u79C1\u548C\u6392\u67E5",
        "\u8BE6\u7EC6\u8BF4\u660E\u65B0\u589E\u5B8C\u6574\u66F4\u65B0\u65E5\u5FD7\uFF0C\u53EF\u67E5\u770B\u5404\u7248\u672C\u53D8\u5316",
        "\u4E3B\u9898\u8272\u73B0\u5728\u4F1A\u540C\u65F6\u5F71\u54CD\u80CC\u666F\u3001\u4FA7\u680F\u3001\u5361\u7247\u3001\u9876\u680F\u548C\u4E3B\u89C6\u89C9\uFF0C\u800C\u4E0D\u4EC5\u662F\u6309\u94AE",
        "\u65B0\u589E\u6E10\u53D8\u4E3B\u9898\u548C\u81EA\u5B9A\u4E49\u53CC\u8272\u6E10\u53D8\uFF0C\u9884\u7F6E\u6E10\u53D8\u53EF\u4E00\u952E\u5207\u6362",
        "\u4E3B\u754C\u9762\u65F6\u95F4\u7EBF\u3001\u6D1E\u5BDF\u3001\u5468\u62A5\u3001\u8D8B\u52BF\u3001K \u7EBF\u548C\u65E5\u5386\u652F\u6301\u4E00\u952E\u653E\u5927\u67E5\u770B",
        "\u56FE\u8868\u653E\u5927\u4E0E\u6536\u8D77\u589E\u52A0\u4ECE\u539F\u4F4D\u7F6E\u5230\u653E\u5927\u533A\u57DF\u7684\u7F29\u653E\u8FC7\u6E21\u52A8\u753B"
      ]
    },
    {
      version: "1.4",
      date: "2026-11-06",
      title: "\u4F7F\u7528\u6D1E\u5BDF\u4E0E\u4E2A\u6027\u5316",
      changes: [
        "\u65B0\u589E\u6BCF\u65E5\u4F7F\u7528 K \u7EBF\u4E0E\u5355\u65E5\u5206\u65F6\u8D70\u52BF\uFF08\u7D2F\u8BA1 + 15 \u5206\u949F\u7528\u91CF\u53CC\u66F2\u7EBF\uFF09",
        "\u591A\u65E5 K \u7EBF\u52A0\u5165 MA5/10/20\u3001\u5206\u7C7B\u6784\u6210\u3001\u5CF0\u503C\u6807\u6CE8\u548C\u4E13\u6CE8\u7387",
        "\u5E94\u7528\u7528\u65F6\u652F\u6301\u81EA\u5B9A\u4E49\u663E\u793A\u540D\u79F0\uFF0C\u663E\u793A\u540D\u4E0D\u5F71\u54CD\u539F\u59CB\u8BB0\u5F55",
        "\u7CFB\u7EDF\u6258\u76D8\u663E\u793A\u4ECA\u65E5\u7528\u65F6\u3001\u5F53\u524D\u5E94\u7528\u548C\u5E38\u7528\u5E94\u7528\uFF0C\u5E76\u8DDF\u968F\u81EA\u5B9A\u4E49\u540D\u79F0",
        "Windows 11 \u542F\u52A8\u65F6\u81EA\u52A8\u5C06\u65F6\u9685\u56FE\u6807\u56FA\u5B9A\u5230\u4EFB\u52A1\u680F\u6258\u76D8",
        "\u65B0\u589E\u7B2C\u4E8C\u5957\u542F\u52A8\u52A8\u753B\uFF08\u540E\u7EED\u547D\u540D\u4E3A\u51E0\u4F55\uFF09",
        "\u7B2C\u4E8C\u5957\u542F\u52A8\u52A8\u753B\u914D\u5957\u4E13\u5C5E\u542F\u52A8\u97F3\u6548",
        "\u8BBE\u7F6E\u4E2D\u53EF\u9884\u89C8\u542F\u52A8\u52A8\u753B",
        "\u65B0\u589E\u81EA\u5B9A\u4E49\u542F\u52A8\u52A8\u753B\uFF0C\u53EF\u4F7F\u7528\u672C\u673A GIF/\u89C6\u9891\u4F5C\u4E3A\u7247\u5934",
        "\u65B0\u589E\u81EA\u5B9A\u4E49\u542F\u52A8\u97F3\u6548\uFF0C\u53EF\u9009\u62E9\u672C\u673A\u97F3\u9891",
        "\u9876\u90E8\u65E5\u671F\u548C\u8BB0\u5F55\u72B6\u6001\u680F\u6EDA\u52A8\u65F6\u56FA\u5B9A",
        "\u4FEE\u590D\u591A\u65E5 K \u7EBF 7 / 14 / 30 \u5929\u8303\u56F4\u5207\u6362\u4E0D\u751F\u6548",
        "\u65B0\u589E\u7B80\u4F53\u4E2D\u6587\u3001\u82F1\u8BED\u548C\u65E5\u8BED\u754C\u9762",
        "\u5B89\u88C5\u65F6\u53EF\u4EE5\u9009\u62E9\u5E94\u7528\u754C\u9762\u8BED\u8A00\uFF0C\u8BBE\u7F6E\u4E2D\u53EF\u968F\u65F6\u5207\u6362",
        "\u7CFB\u7EDF\u6258\u76D8\u83DC\u5355\u548C\u901A\u77E5\u8DDF\u968F\u754C\u9762\u8BED\u8A00",
        "\u4E00\u5468\u8282\u594F\u65B0\u589E\u5E94\u7528\u6298\u7EBF\uFF0C\u53EF\u5207\u6362\u67E5\u770B\u6BCF\u4E2A\u5E94\u7528\u6BCF\u5929\u7684\u4F7F\u7528\u65F6\u957F",
        "\u65B0\u589E\u9636\u6BB5\u590D\u76D8\uFF1A\u79BB\u7EBF\u6D1E\u5BDF\u3001\u53EF\u7F16\u8F91\u5907\u6CE8\u548C AI \u5BFC\u51FA\u6587\u4EF6",
        "\u652F\u6301\u5BFC\u51FA\u590D\u76D8\u65F6\u9009\u62E9\u4FDD\u5B58\u8DEF\u5F84",
        "\u65B0\u589E\u754C\u9762\u6587\u5B57\u5927\u5C0F\u8C03\u8282\uFF0890%\u2013120%\uFF09",
        "\u65B0\u589E\u603B\u4F53\u5B57\u53F7\u548C\u5206\u5C42\u5B57\u53F7\u8C03\u8282",
        "\u542F\u52A8\u52A8\u753B\u65B0\u589E\u968F\u673A\u540D\u8A00",
        "\u8BBE\u7F6E\u7A97\u53E3\u6309\u5E38\u89C4\u3001\u9690\u79C1\u3001\u5916\u89C2\u3001\u6570\u636E\u5206\u7C7B",
        "\u5E94\u7528\u7528\u65F6\u652F\u6301\u5220\u9664\u5F53\u524D\u8303\u56F4\u7684\u5E94\u7528\u8BB0\u5F55",
        "\u5220\u9664\u786E\u8BA4\u6539\u4E3A\u5E94\u7528\u5185\u786E\u8BA4\u5F39\u7A97",
        "\u5E94\u7528\u7528\u65F6\u663E\u793A\u8F6F\u4EF6\u771F\u5B9E\u56FE\u6807",
        "\u5E94\u7528\u7528\u65F6\u652F\u6301\u7B80\u5316\u56FE\u6807",
        "\u989C\u8272\u5F39\u7A97\u53EF\u5355\u72EC\u8C03\u6574\u6BCF\u4E2A\u5E94\u7528\u7684\u56FE\u6807\u6837\u5F0F",
        "\u989C\u8272\u5F39\u7A97\u652F\u6301\u81EA\u5B9A\u4E49\u5E94\u7528\u56FE\u6807",
        "\u65B0\u589E\u6BCF\u65E5\u4F7F\u7528 K \u7EBF\u6982\u5FF5\u56FE",
        "K \u7EBF\u652F\u6301 6 \u5C0F\u65F6\u5F3A\u5EA6\u4E0E\u6BCF\u65E5\u603B\u91CF\u4E24\u79CD\u6307\u6807",
        "\u65B0\u589E\u5355\u65E5\u5206\u65F6 K \u7EBF"
      ]
    },
    {
      version: "1.3.0",
      date: "2026-11-02",
      title: "\u5206\u7C7B\u3001\u7EDF\u8BA1\u4E0E\u53EF\u9760\u6027",
      changes: [
        "\u54C1\u724C\u66F4\u540D\u4E3A\u65F6\u9685 Nookhour",
        "\u65B0\u589E\u5E94\u7528\u5206\u7C7B\uFF1A\u5DE5\u4F5C\u3001\u6C9F\u901A\u3001\u5B66\u4E60\u3001\u5A31\u4E50\u3001\u5176\u4ED6\uFF0C\u5206\u7C7B\u53EF\u76F4\u63A5\u5728\u5E94\u7528\u7528\u65F6\u4E2D\u4FEE\u6539",
        "\u65B0\u589E\u4E13\u6CE8\u5360\u6BD4\u3001\u5206\u7C7B\u73AF\u56FE\u3001\u8FD1\u516D\u4E2A\u6708\u5206\u7C7B\u8D8B\u52BF\u548C\u4E0A\u671F\u5BF9\u6BD4",
        "\u65B0\u589E\u81EA\u5B9A\u4E49\u5E94\u7528\u989C\u8272\u300118 \u4E2A\u63A8\u8350\u8272\u548C RGB/HEX \u81EA\u5B9A\u4E49\u989C\u8272",
        "\u65F6\u95F4\u7EBF\u652F\u6301 100%\u2013400% \u7F29\u653E\uFF0C\u523B\u5EA6\u81EA\u9002\u5E94 3 \u5C0F\u65F6/1 \u5C0F\u65F6/30 \u5206\u949F/15 \u5206\u949F",
        "\u5E94\u7528\u6392\u884C\u3001\u65F6\u95F4\u660E\u7EC6\u4E0E\u65F6\u95F4\u7EBF\u3001\u5468\u67F1\u5F62\u8054\u52A8\u9AD8\u4EAE",
        "\u5468\u8282\u594F\u652F\u6301\u6309\u5E94\u7528\u8272\u6BB5\u67E5\u770B\u5F53\u5929\u5177\u4F53\u4F7F\u7528\u65F6\u6BB5",
        "\u6570\u636E\u5E93\u5347\u7EA7\u5230 v3\uFF1A\u65E5\u7EA7\u6C47\u603B\u3001\u5386\u53F2\u56DE\u586B\u3001\u7F16\u8F91\u540E\u81EA\u52A8\u91CD\u7B97",
        "\u589E\u5F3A\u5355\u5B9E\u4F8B\u4E92\u65A5\u3001WebView2 \u68C0\u6D4B\u3001\u6570\u636E\u5E93\u7EF4\u62A4\u548C\u542F\u52A8\u9879\u5F00\u5173"
      ]
    },
    {
      version: "1.2.0",
      date: "2026-11-01",
      title: "\u7F16\u8F91\u3001\u5907\u4EFD\u4E0E\u6570\u636E\u5B89\u5168",
      changes: [
        "\u70B9\u51FB\u65F6\u95F4\u5757\u53EF\u62C6\u5206\u3001\u5408\u5E76\u3001\u5220\u9664\u6216\u6539\u6210\u79BB\u5F00",
        "\u65B0\u589E\u624B\u52A8\u8865\u5F55\u79BB\u7EBF\u65F6\u95F4",
        "\u65B0\u589E\u5B8C\u6574 JSON \u5907\u4EFD/\u6062\u590D\u3001SQLite \u4E0B\u8F7D\u548C\u6BCF\u65E5\u81EA\u52A8\u5907\u4EFD",
        "\u6570\u636E\u5E93\u5347\u7EA7\u5230 v2\uFF0C\u589E\u52A0\u6765\u6E90\u548C\u5907\u6CE8\u5B57\u6BB5",
        "\u5B89\u88C5\u5305\u5378\u8F7D\u65F6\u8BE2\u95EE\u4FDD\u7559\u8FD8\u662F\u5220\u9664\u4F7F\u7528\u6570\u636E"
      ]
    },
    {
      version: "1.1.0",
      date: "2026-10-31",
      title: "\u9690\u79C1\u63A7\u5236",
      changes: [
        "\u65B0\u589E\u6309\u5E94\u7528\u6392\u9664\u548C\u654F\u611F\u6807\u9898\u6253\u7801/\u5FFD\u7565",
        "\u65B0\u589E 15/30/60 \u5206\u949F\u5FEB\u901F\u6682\u505C",
        "\u9996\u6B21\u542F\u52A8\u5C55\u793A\u9690\u79C1\u8BF4\u660E\uFF0C\u786E\u8BA4\u540E\u624D\u5F00\u59CB\u8BB0\u5F55",
        "\u8BBE\u7F6E\u4E2D\u53EF\u6E05\u9664\u5168\u90E8\u4F7F\u7528\u8BB0\u5F55"
      ]
    },
    {
      version: "1.0.0",
      date: "2026-10-30",
      title: "\u9996\u4E2A\u7248\u672C",
      changes: [
        "\u524D\u53F0\u5E94\u7528\u4F7F\u7528\u65F6\u957F\u3001\u65F6\u95F4\u7EBF\u3001\u5468\u8282\u594F\u548C\u5E94\u7528\u6392\u884C",
        "\u5168\u5E74\u4F7F\u7528\u65E5\u5386\u3001\u6708\u5EA6\u7528\u91CF\u548C\u81EA\u5B9A\u4E49\u80CC\u666F",
        "\u900F\u660E\u5EA6\u3001\u6A21\u7CCA\u3001\u4E3B\u9898\u8272\u548C\u663C\u591C\u6A21\u5F0F",
        "\u542F\u52A8\u52A8\u753B\u4E0E\u97F3\u6548\u3001\u7CFB\u7EDF\u6258\u76D8\u3001\u5F00\u673A\u81EA\u542F"
      ]
    }
  ];
  var APP_CATEGORIES = [
    { key: "work", label: "\u5DE5\u4F5C", color: "#4F7666" },
    { key: "communication", label: "\u6C9F\u901A", color: "#6C8EBF" },
    { key: "learning", label: "\u5B66\u4E60", color: "#C4A24F" },
    { key: "entertainment", label: "\u5A31\u4E50", color: "#C77972" },
    { key: "other", label: "\u5176\u4ED6", color: "#7B858A" }
  ];
  var CATEGORY_LABELS = Object.fromEntries(APP_CATEGORIES.map((c) => [c.key, c.label]));
  var CATEGORY_COLORS = Object.fromEntries(APP_CATEGORIES.map((c) => [c.key, c.color]));
  var BOOT_QUOTES = {
    zh: [
      { text: "\u901D\u8005\u5982\u65AF\u592B\uFF0C\u4E0D\u820D\u663C\u591C\u3002", author: "\u5B54\u5B50" },
      { text: "\u4EBA\u751F\u5929\u5730\u4E4B\u95F4\uFF0C\u82E5\u767D\u9A79\u4E4B\u8FC7\u9699\uFF0C\u5FFD\u7136\u800C\u5DF2\u3002", author: "\u5E84\u5B50" },
      { text: "\u4E00\u5BF8\u5149\u9634\u4E00\u5BF8\u91D1\uFF0C\u5BF8\u91D1\u96BE\u4E70\u5BF8\u5149\u9634\u3002", author: "\u8C1A\u8BED" },
      { text: "\u76DB\u5E74\u4E0D\u91CD\u6765\uFF0C\u4E00\u65E5\u96BE\u518D\u6668\u3002", author: "\u9676\u6E0A\u660E" },
      { text: "\u83AB\u7B49\u95F2\uFF0C\u767D\u4E86\u5C11\u5E74\u5934\uFF0C\u7A7A\u60B2\u5207\u3002", author: "\u5CB3\u98DE" },
      { text: "\u65F6\u95F4\u662F\u4E00\u5207\u8D22\u5BCC\u4E2D\u6700\u5B9D\u8D35\u7684\u8D22\u5BCC\u3002", author: "\u5FB7\u5965\u5F17\u62C9\u65AF\u591A" }
    ],
    en: [
      { text: "Time is the most valuable thing a man can spend.", author: "Theophrastus" },
      { text: "Better three hours too soon than a minute too late.", author: "William Shakespeare" },
      { text: "Time flies over us, but leaves its shadow behind.", author: "Nathaniel Hawthorne" },
      { text: "Time and tide wait for no man.", author: "Proverb" },
      { text: "Make use of time, let not advantage slip.", author: "William Shakespeare" }
    ],
    ja: [
      { text: "\u6642\u306F\u91D1\u306A\u308A\u3002", author: "\u3053\u3068\u308F\u3056" },
      { text: "\u5149\u9670\u77E2\u306E\u5982\u3057\u3002", author: "\u3053\u3068\u308F\u3056" },
      { text: "\u5C11\u5E74\u8001\u3044\u6613\u304F\u5B66\u6210\u308A\u96E3\u3057\u3002", author: "\u3053\u3068\u308F\u3056" },
      { text: "\u4E00\u65E5\u306E\u8A08\u306F\u671D\u306B\u3042\u308A\u3002", author: "\u3053\u3068\u308F\u3056" },
      { text: "\u6642\u306F\u6700\u3082\u8CB4\u91CD\u306A\u8CA1\u7523\u3067\u3042\u308B\u3002", author: "\u30C6\u30AA\u30D5\u30E9\u30B9\u30C8\u30B9" }
    ]
  };
  var APP_PALETTE = [
    ["#4F7666", "\u6DF1\u677E\u7EFF"],
    ["#6C8EBF", "\u96FE\u6D77\u84DD"],
    ["#5E7FB2", "\u975B\u9752"],
    ["#6E8E91", "\u9752\u7070"],
    ["#789D70", "\u9F20\u5C3E\u8349"],
    ["#7E9E64", "\u6A44\u6984\u7EFF"],
    ["#5C9270", "\u677E\u77F3\u7EFF"],
    ["#7C8F4E", "\u82D4\u7EFF"],
    ["#C4A24F", "\u7425\u73C0"],
    ["#AD8B63", "\u9A7C\u8272"],
    ["#D08A5E", "\u8D64\u9676"],
    ["#B57A5B", "\u7816\u7EA2"],
    ["#C77972", "\u73CA\u745A"],
    ["#A56A78", "\u6885\u5B50"],
    ["#D58C9B", "\u6A31\u7C89"],
    ["#A77FA8", "\u7D2B\u85E4"],
    ["#9A7FA1", "\u85D5\u7D2B"],
    ["#7B858A", "\u77F3\u677F\u7070"]
  ];
  var COLORS = [
    "#4F7666",
    "#6C8EBF",
    "#D08A5E",
    "#C4A24F",
    "#A77FA8",
    "#789D70",
    "#C77972",
    "#6E8E91",
    "#AD8B63",
    "#7B858A"
  ];
  var APP_COLORS = {
    "Visual Studio Code": "#4F7666",
    "Microsoft Edge": "#6C8EBF",
    "Google Chrome": "#C29A57",
    "\u5FAE\u4FE1": "#7E9E64",
    "Microsoft Word": "#5E7FB2",
    "Microsoft Excel": "#5C9270",
    "Windows Terminal": "#9A855D",
    "\u6587\u4EF6\u8D44\u6E90\u7BA1\u7406\u5668": "#C7A04E",
    "\u7F51\u6613\u4E91\u97F3\u4E50": "#C77972",
    "\u54D4\u54E9\u54D4\u54E9": "#D58C9B",
    "Figma": "#9A7FA1",
    "Notion": "#7C7B74",
    "PowerShell": "#6D8796"
  };
  var GLYPHS = {
    "Visual Studio Code": "VS",
    "Microsoft Edge": "e",
    "Google Chrome": "C",
    "\u5FAE\u4FE1": "\u5FAE",
    "Microsoft Word": "W",
    "Microsoft Excel": "X",
    "Windows Terminal": ">_",
    "PowerShell": ">_",
    "\u6587\u4EF6\u8D44\u6E90\u7BA1\u7406\u5668": "EX",
    "\u7F51\u6613\u4E91\u97F3\u4E50": "\u266A",
    "\u54D4\u54E9\u54D4\u54E9": "B",
    "Figma": "F",
    "Notion": "N"
  };
  var REVIEW_UI = {
    zh: {
      total: "\u603B\u4F7F\u7528",
      average: "\u65E5\u5747",
      focus: "\u4E13\u6CE8\u5360\u6BD4",
      appCount: "\u5E94\u7528\u6570",
      switches: "\u5E94\u7528\u5207\u6362",
      peak: "\u9AD8\u5CF0\u65F6\u6BB5",
      longest: "\u6700\u957F\u8FDE\u7EED",
      noCompare: "\u6682\u65E0\u4E0A\u671F\u6570\u636E",
      deltaUp: "\u8F83\u4E0A\u671F +{pct}%",
      deltaDown: "\u8F83\u4E0A\u671F {pct}%",
      deltaSame: "\u4E0E\u4E0A\u671F\u6301\u5E73",
      focusSub: "\u8F83\u4E0A\u671F {delta} \u4E2A\u767E\u5206\u70B9",
      appSub: "{days} \u5929\u6709\u8BB0\u5F55",
      switchSub: "\u6700\u957F\u8FDE\u7EED {value}",
      noApps: "\u672C\u671F\u6682\u65E0\u5E94\u7528\u6570\u636E",
      noInsights: "\u672C\u671F\u6570\u636E\u8FD8\u4E0D\u8DB3\u4EE5\u751F\u6210\u6D1E\u5BDF",
      categories: "\u5206\u7C7B\u5206\u5E03",
      apps: "\u5E94\u7528\u6392\u884C",
      mostUsed: "\u672C\u671F\u4F7F\u7528\u6700\u591A",
      insights: "\u81EA\u52A8\u6D1E\u5BDF",
      localRules: "\u57FA\u4E8E\u672C\u5730\u89C4\u5219",
      notes: "\u6211\u7684\u590D\u76D8",
      notesSub: "\u81EA\u52A8\u4FDD\u5B58\u5230\u672C\u673A",
      highlights: "\u672C\u671F\u4EAE\u70B9",
      issues: "\u9047\u5230\u7684\u95EE\u9898",
      next: "\u4E0B\u4E00\u6B65",
      freeNotes: "\u81EA\u7531\u5907\u6CE8",
      highlightsPlaceholder: "\u505A\u5F97\u597D\u7684\u5730\u65B9\u2026",
      issuesPlaceholder: "\u5361\u4F4F\u7684\u5730\u65B9\u2026",
      nextPlaceholder: "\u4E0B\u4E00\u9636\u6BB5\u60F3\u8C03\u6574\u4EC0\u4E48\u2026",
      notesPlaceholder: "\u5176\u4ED6\u60F3\u8BB0\u4E0B\u7684\u5185\u5BB9\u2026",
      save: "\u4FDD\u5B58\u590D\u76D8",
      saved: "\u590D\u76D8\u5DF2\u4FDD\u5B58",
      saveFailed: "\u590D\u76D8\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5",
      exportAI: "\u5BFC\u51FA\u7ED9 AI",
      exported: "\u5DF2\u5BFC\u51FA\u7ED9 AI \u7684\u6570\u636E\u6587\u4EF6",
      savedTo: "\u5DF2\u4FDD\u5B58\u5230\uFF1A{path}",
      privacy: "\u5BFC\u51FA\u7684\u6587\u4EF6\u53EA\u5305\u542B\u805A\u5408\u7EDF\u8BA1\u548C\u4F60\u7684\u5907\u6CE8\uFF0C\u4E0D\u5305\u542B\u7A97\u53E3\u6807\u9898\u3001\u7F51\u5740\u6216\u65F6\u95F4\u7EBF\u6761\u76EE\u3002",
      periodWeek: "\u672C\u5468",
      periodMonth: "\u672C\u6708",
      previous: "\u4E0A\u4E00\u671F",
      nextPeriod: "\u4E0B\u4E00\u671F",
      backToPeriod: "\u56DE\u5230\u672C\u671F",
      loading: "\u6B63\u5728\u6574\u7406\u672C\u671F\u6570\u636E\u2026",
      loadFailed: "\u590D\u76D8\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5"
    },
    en: {
      total: "Total usage",
      average: "Daily average",
      focus: "Focus ratio",
      appCount: "Apps",
      switches: "App switches",
      peak: "Peak hour",
      longest: "Longest run",
      noCompare: "No previous period data",
      deltaUp: "{pct}% vs previous",
      deltaDown: "{pct}% vs previous",
      deltaSame: "Same as previous",
      focusSub: "{delta} pp vs previous",
      appSub: "{days} active days",
      switchSub: "Longest run {value}",
      noApps: "No app data for this period",
      noInsights: "Not enough data for insights yet",
      categories: "Category mix",
      apps: "App ranking",
      mostUsed: "Most used this period",
      insights: "Automated insights",
      localRules: "Based on local rules",
      notes: "My review",
      notesSub: "Saved locally automatically",
      highlights: "Highlights",
      issues: "Challenges",
      next: "Next steps",
      freeNotes: "Notes",
      highlightsPlaceholder: "What went well\u2026",
      issuesPlaceholder: "What got in the way\u2026",
      nextPlaceholder: "What to adjust next period\u2026",
      notesPlaceholder: "Anything else\u2026",
      save: "Save review",
      saved: "Review saved",
      saveFailed: "Could not save the review. Try again.",
      exportAI: "Export for AI",
      exported: "AI data file exported",
      savedTo: "Saved to: {path}",
      privacy: "The export contains aggregate statistics and your notes only \u2014 no window titles, URLs, or timeline entries.",
      periodWeek: "This week",
      periodMonth: "This month",
      previous: "Previous period",
      nextPeriod: "Next period",
      backToPeriod: "Back to this period",
      loading: "Preparing this period's data\u2026",
      loadFailed: "Could not load the review. Try again."
    },
    ja: {
      total: "\u7DCF\u4F7F\u7528\u6642\u9593",
      average: "1\u65E5\u5E73\u5747",
      focus: "\u96C6\u4E2D\u7387",
      appCount: "\u30A2\u30D7\u30EA\u6570",
      switches: "\u30A2\u30D7\u30EA\u5207\u308A\u66FF\u3048",
      peak: "\u30D4\u30FC\u30AF\u6642\u9593",
      longest: "\u6700\u9577\u9023\u7D9A",
      noCompare: "\u524D\u671F\u30C7\u30FC\u30BF\u306A\u3057",
      deltaUp: "\u524D\u671F\u6BD4 +{pct}%",
      deltaDown: "\u524D\u671F\u6BD4 {pct}%",
      deltaSame: "\u524D\u671F\u3068\u540C\u3058",
      focusSub: "\u524D\u671F\u6BD4 {delta} \u30DD\u30A4\u30F3\u30C8",
      appSub: "\u8A18\u9332\u65E5\u6570 {days} \u65E5",
      switchSub: "\u6700\u9577\u9023\u7D9A {value}",
      noApps: "\u3053\u306E\u671F\u9593\u306E\u30A2\u30D7\u30EA\u30C7\u30FC\u30BF\u306F\u3042\u308A\u307E\u305B\u3093",
      noInsights: "\u307E\u3060\u30A4\u30F3\u30B5\u30A4\u30C8\u3092\u751F\u6210\u3067\u304D\u308B\u30C7\u30FC\u30BF\u304C\u3042\u308A\u307E\u305B\u3093",
      categories: "\u30AB\u30C6\u30B4\u30EA\u5206\u5E03",
      apps: "\u30A2\u30D7\u30EA\u30E9\u30F3\u30AD\u30F3\u30B0",
      mostUsed: "\u4ECA\u671F\u306E\u4F7F\u7528\u4E0A\u4F4D",
      insights: "\u81EA\u52D5\u30A4\u30F3\u30B5\u30A4\u30C8",
      localRules: "\u30ED\u30FC\u30AB\u30EB\u30EB\u30FC\u30EB\u306B\u57FA\u3065\u304F",
      notes: "\u30DE\u30A4\u30EC\u30D3\u30E5\u30FC",
      notesSub: "\u30ED\u30FC\u30AB\u30EB\u306B\u81EA\u52D5\u4FDD\u5B58",
      highlights: "\u4ECA\u671F\u306E\u30CF\u30A4\u30E9\u30A4\u30C8",
      issues: "\u8AB2\u984C",
      next: "\u6B21\u306E\u30B9\u30C6\u30C3\u30D7",
      freeNotes: "\u30E1\u30E2",
      highlightsPlaceholder: "\u3046\u307E\u304F\u3044\u3063\u305F\u3053\u3068\u2026",
      issuesPlaceholder: "\u8A70\u307E\u3063\u305F\u3053\u3068\u2026",
      nextPlaceholder: "\u6B21\u306B\u8ABF\u6574\u3057\u305F\u3044\u3053\u3068\u2026",
      notesPlaceholder: "\u305D\u306E\u4ED6\u306E\u30E1\u30E2\u2026",
      save: "\u30EC\u30D3\u30E5\u30FC\u3092\u4FDD\u5B58",
      saved: "\u30EC\u30D3\u30E5\u30FC\u3092\u4FDD\u5B58\u3057\u307E\u3057\u305F",
      saveFailed: "\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u5F8C\u3067\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
      exportAI: "AI \u7528\u306B\u66F8\u304D\u51FA\u3059",
      exported: "AI \u7528\u30C7\u30FC\u30BF\u3092\u66F8\u304D\u51FA\u3057\u307E\u3057\u305F",
      savedTo: "\u4FDD\u5B58\u5148: {path}",
      privacy: "\u66F8\u304D\u51FA\u3059\u30D5\u30A1\u30A4\u30EB\u306B\u306F\u96C6\u8A08\u30C7\u30FC\u30BF\u3068\u30E1\u30E2\u3060\u3051\u304C\u542B\u307E\u308C\u307E\u3059\u3002\u30A6\u30A3\u30F3\u30C9\u30A6\u30BF\u30A4\u30C8\u30EB\u3001URL\u3001\u30BF\u30A4\u30E0\u30E9\u30A4\u30F3\u306F\u542B\u307E\u308C\u307E\u305B\u3093\u3002",
      periodWeek: "\u4ECA\u9031",
      periodMonth: "\u4ECA\u6708",
      previous: "\u524D\u306E\u671F\u9593",
      nextPeriod: "\u6B21\u306E\u671F\u9593",
      backToPeriod: "\u4ECA\u671F\u306B\u623B\u308B",
      loading: "\u4ECA\u671F\u306E\u30C7\u30FC\u30BF\u3092\u6574\u7406\u3057\u3066\u3044\u307E\u3059\u2026",
      loadFailed: "\u30EC\u30D3\u30E5\u30FC\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u5F8C\u3067\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002"
    }
  };
  var REVIEW_CATEGORY_NAMES = {
    zh: { work: "\u5DE5\u4F5C", communication: "\u6C9F\u901A", learning: "\u5B66\u4E60", entertainment: "\u5A31\u4E50", other: "\u5176\u4ED6" },
    en: { work: "Work", communication: "Communication", learning: "Learning", entertainment: "Entertainment", other: "Other" },
    ja: { work: "\u4ED5\u4E8B", communication: "\u30B3\u30DF\u30E5\u30CB\u30B1\u30FC\u30B7\u30E7\u30F3", learning: "\u5B66\u7FD2", entertainment: "\u5A2F\u697D", other: "\u305D\u306E\u4ED6" }
  };
  var REVIEW_WEEKDAYS = {
    zh: ["\u5468\u65E5", "\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D"],
    en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    ja: ["\u65E5\u66DC\u65E5", "\u6708\u66DC\u65E5", "\u706B\u66DC\u65E5", "\u6C34\u66DC\u65E5", "\u6728\u66DC\u65E5", "\u91D1\u66DC\u65E5", "\u571F\u66DC\u65E5"]
  };
  var WEEKDAYS = ["\u5468\u65E5", "\u5468\u4E00", "\u5468\u4E8C", "\u5468\u4E09", "\u5468\u56DB", "\u5468\u4E94", "\u5468\u516D"];

  // src/dom.js
  var $ = (sel, root = document) => root.querySelector(sel);
  var $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  function displayAppName(app) {
    const names = state.data?.settings?.app_names || {};
    const original = String(app || "");
    return Object.prototype.hasOwnProperty.call(names, original) ? names[original] : original;
  }
  function appNameTitle(app) {
    const original = String(app || "");
    const display = displayAppName(original);
    return display === original ? display : `${display} \xB7 \u539F\u59CB\u540D\uFF1A${original}`;
  }
  function rankDenominator(data) {
    if (state.rankPercentMode === "day") return 86400;
    const active = Number(data?.summary?.active_seconds);
    if (Number.isFinite(active) && active > 0) return active;
    const total = (data?.apps || []).reduce((sum, app) => sum + Number(app.seconds || 0), 0);
    return Math.max(1, total);
  }
  function rankPercent(seconds, data) {
    const denominator = rankDenominator(data);
    return Math.min(100, Math.max(0, (Number(seconds) || 0) / denominator * 100));
  }
  function esc(value) {
    return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
  }
  function pad(n) {
    return String(n).padStart(2, "0");
  }
  function localISODate(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseLocalDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(iso, delta) {
    const d = parseLocalDate(iso);
    d.setDate(d.getDate() + delta);
    return localISODate(d);
  }
  function fmtClock(seconds) {
    const d = new Date(seconds * 1e3);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function syncFontScaleControl(value) {
    const numeric = Math.round(Number(value) || 100);
    const range = $("#fontScaleRange");
    if (range) range.value = String(numeric);
    setText("fontScaleValue", `${numeric}%`);
    $$("[data-font-scale]").forEach((button) => {
      button.classList.toggle("active", Number(button.dataset.fontScale) === numeric);
    });
  }
  function applyFontScale(value) {
    const parsed = Math.round(Number(value) || 100);
    const scale = Math.min(120, Math.max(90, parsed));
    state.fontScale = scale;
    document.documentElement.style.setProperty("--font-scale", String(scale / 100));
    syncFontScaleControl(scale);
    try {
      localStorage.setItem("timenook.fontScale", String(scale));
    } catch (error) {
    }
    reportNativeChromeMetrics();
  }
  function applyFontGroupScales(values = {}) {
    const clamp = (value) => Math.min(130, Math.max(80, Math.round(Number(value) || 100)));
    const groups = {
      small: clamp(values.font_scale_small ?? values.small ?? state.fontScaleSmall),
      body: clamp(values.font_scale_body ?? values.body ?? state.fontScaleBody),
      large: clamp(values.font_scale_large ?? values.large ?? state.fontScaleLarge)
    };
    state.fontScaleSmall = groups.small;
    state.fontScaleBody = groups.body;
    state.fontScaleLarge = groups.large;
    document.documentElement.style.setProperty("--font-scale-small", String(groups.small / 100));
    document.documentElement.style.setProperty("--font-scale-body", String(groups.body / 100));
    document.documentElement.style.setProperty("--font-scale-large", String(groups.large / 100));
    const ids = { small: "Small", body: "Body", large: "Large" };
    for (const [key, suffix] of Object.entries(ids)) {
      const input = $(`#fontScale${suffix}`);
      if (input) input.value = String(groups[key]);
      setText(`fontScale${suffix}Value`, `${groups[key]}%`);
      try {
        localStorage.setItem(`nookhour.fontScale${suffix}`, String(groups[key]));
      } catch (error) {
      }
    }
  }
  function fmtDuration(seconds, style = "long") {
    const s = Math.max(0, Math.round(seconds || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s % 3600 / 60);
    if (style === "compact") {
      const japanese = window.I18N?.current?.() === "ja";
      if (japanese) {
        if (h > 0) return m > 0 ? `${h}\u6642\u9593${m}\u5206` : `${h}\u6642\u9593`;
        if (m > 0) return `${m}\u5206`;
        return s > 0 ? `${s}\u79D2` : "0\u5206";
      }
      if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
      if (m > 0) return `${m}m`;
      return s > 0 ? `${s}s` : "0m";
    }
    if (h > 0) return m > 0 ? `${h} \u5C0F\u65F6 ${m} \u5206\u949F` : `${h} \u5C0F\u65F6`;
    if (m > 0) return `${m} \u5206\u949F`;
    return s > 0 ? `${s} \u79D2` : "0 \u5206\u949F";
  }
  function fmtElapsed(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s % 3600 / 60);
    if (h > 0) return `${h}\u5C0F\u65F6 ${pad(m)}\u5206`;
    if (m > 0) return `${m}\u5206 ${pad(s % 60)}\u79D2`;
    return `${s}\u79D2`;
  }
  function fmtClockPrecise(value) {
    const d = new Date(Number(value) * 1e3);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  function fmtRange(start, end) {
    return `${fmtClock(start)} \u2013 ${fmtClock(end)}`;
  }
  function fmtDay(iso) {
    const d = parseLocalDate(iso);
    return `${d.getMonth() + 1}\u6708${d.getDate()}\u65E5`;
  }
  function fmtDayLong(iso) {
    const d = parseLocalDate(iso);
    return `${d.getMonth() + 1}\u6708${d.getDate()}\u65E5 \xB7 ${WEEKDAYS[d.getDay()]}`;
  }
  function dateRelation(iso, todayIso) {
    if (iso === todayIso) return "\u4ECA\u5929";
    if (iso === addDays(todayIso, -1)) return "\u6628\u5929";
    return "";
  }
  function greeting() {
    const h = (/* @__PURE__ */ new Date()).getHours();
    if (h < 5) return "\u591C\u6DF1\u4E86\uFF0C";
    if (h < 9) return "\u65E9\u4E0A\u597D\uFF0C";
    if (h < 12) return "\u4E0A\u5348\u597D\uFF0C";
    if (h < 14) return "\u4E2D\u5348\u597D\uFF0C";
    if (h < 18) return "\u4E0B\u5348\u597D\uFF0C";
    if (h < 23) return "\u665A\u4E0A\u597D\uFF0C";
    return "\u591C\u6DF1\u4E86\uFF0C";
  }
  function colorFor(name) {
    const custom = state.data?.settings?.app_colors?.[name];
    if (typeof custom === "string" && /^#[0-9a-f]{6}$/i.test(custom)) return custom;
    if (APP_COLORS[name]) return APP_COLORS[name];
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = hash * 31 + name.charCodeAt(i) >>> 0;
    return COLORS[hash % COLORS.length];
  }
  function glyphFor(name) {
    if (GLYPHS[name]) return GLYPHS[name];
    const clean = name.replace(/\s+/g, " ").trim();
    return clean ? clean.slice(0, 1).toUpperCase() : "\xB7";
  }
  function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  }
  function showToast(message, options = {}) {
    const toast = $("#toast");
    toast.innerHTML = "";
    const text = document.createElement("span");
    text.textContent = message;
    toast.appendChild(text);
    if (options.actionLabel) {
      const action = document.createElement("button");
      action.type = "button";
      action.className = "toast-action";
      action.textContent = options.actionLabel;
      action.addEventListener("click", () => {
        toast.hidden = true;
        clearTimeout(state.toastTimer);
        if (typeof options.onAction === "function") options.onAction();
      });
      toast.appendChild(action);
    }
    toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, options.duration || 2800);
  }

  // src/scroll.js
  var floatingFrame = 0;
  function scheduleFloatingScrollbar() {
    if (floatingFrame) return;
    floatingFrame = requestAnimationFrame(() => {
      floatingFrame = 0;
      updateFloatingScrollbar();
    });
  }
  function updateFloatingScrollbar() {
    const bar = $("#floatingScrollbar");
    const thumb = $("#floatingScrollbarThumb");
    if (!bar || !thumb) return;
    const viewport = window.innerHeight;
    const total = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    const maxScroll = total - viewport;
    const blocked = document.body.classList.contains("modal-open") || document.body.classList.contains("boot-lock");
    if (maxScroll <= 2 || blocked) {
      bar.classList.remove("visible");
      return;
    }
    const thumbHeight = Math.max(46, Math.round(viewport * viewport / total));
    const maxTop = Math.max(0, viewport - thumbHeight);
    const top = Math.min(maxTop, Math.max(0, window.scrollY / maxScroll * maxTop));
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translateY(${top}px)`;
    bar.classList.add("visible");
  }
  var navFrame = 0;
  function scheduleActiveNav() {
    if (navFrame) return;
    navFrame = requestAnimationFrame(() => {
      navFrame = 0;
      updateActiveNav();
    });
  }
  function updateActiveNav() {
    const items = $$(".nav-item");
    const targets = items.map((item) => document.getElementById(item.dataset.nav)).filter(Boolean);
    if (!targets.length) return;
    const marker = window.innerHeight * 0.34;
    let activeId = targets[0].id;
    for (const section of targets) {
      if (section.getBoundingClientRect().top <= marker) activeId = section.id;
    }
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
    if (atBottom) activeId = targets[targets.length - 1].id;
    items.forEach((item) => {
      const active = item.dataset.nav === activeId;
      item.classList.toggle("active", active);
      if (active) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    });
  }

  // src/calendar.js
  var MIN_CALENDAR_YEAR = 2010;
  function calendarYearBounds() {
    const current = Number((state.today || localISODate(/* @__PURE__ */ new Date())).slice(0, 4));
    return { min: Math.min(MIN_CALENDAR_YEAR, current), max: current };
  }
  function populateCalendarYears() {
    const select = $("#calendarYear");
    const { min, max } = calendarYearBounds();
    const selected2 = Math.min(max, Math.max(min, Number(state.calendarYear) || max));
    select.innerHTML = "";
    for (let year = max; year >= min; year--) {
      const option = document.createElement("option");
      option.value = String(year);
      option.textContent = `${year} \u5E74`;
      select.appendChild(option);
    }
    select.value = String(selected2);
    state.calendarYear = selected2;
  }
  async function loadCalendar(year) {
    const { min, max } = calendarYearBounds();
    year = Math.min(max, Math.max(min, Number(year)));
    state.calendarYear = year;
    state.calendarLoading = true;
    $("#calendarYear").value = String(year);
    $("#calendarPrev").disabled = year <= min;
    $("#calendarNext").disabled = year >= max;
    $("#yearGrid").innerHTML = "";
    $("#yearLoading").hidden = false;
    $("#yearLoading").textContent = "\u6B63\u5728\u6574\u7406\u8FD9\u4E00\u5E74\u7684\u65F6\u95F4\u2026";
    try {
      const response = await fetch(`/api/calendar?year=${year}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      state.calendarData = payload.calendar;
      renderCalendar(state.calendarData);
      scheduleActiveNav();
      scheduleFloatingScrollbar();
    } catch (error) {
      $("#yearLoading").textContent = "\u8FD9\u4E00\u5E74\u6682\u65F6\u8BFB\u53D6\u5931\u8D25\uFF0C\u7A0D\u540E\u518D\u8BD5";
    } finally {
      state.calendarLoading = false;
    }
  }
  function heatStyle(seconds, maxSeconds) {
    if (!seconds) return "";
    const ratio = Math.min(1, seconds / Math.max(1, maxSeconds));
    const alpha = 0.1 + Math.sqrt(ratio) * 0.82;
    const percent = Math.round(alpha * 100);
    return `--heat: color-mix(in srgb, var(--green) ${percent}%, transparent);${alpha > 0.46 ? "--day-ink:#f7f5ea;" : ""}`;
  }
  function renderCalendar(calendar) {
    if (!calendar) return;
    state.calendarNamesSignature = JSON.stringify(state.data?.settings?.app_names || {});
    const loading = $("#yearLoading");
    loading.hidden = true;
    const grid = $("#yearGrid");
    const months = ["\u4E00\u6708", "\u4E8C\u6708", "\u4E09\u6708", "\u56DB\u6708", "\u4E94\u6708", "\u516D\u6708", "\u4E03\u6708", "\u516B\u6708", "\u4E5D\u6708", "\u5341\u6708", "\u5341\u4E00\u6708", "\u5341\u4E8C\u6708"];
    const weekdays = ["\u4E00", "\u4E8C", "\u4E09", "\u56DB", "\u4E94", "\u516D", "\u65E5"];
    const dayMap = new Map((calendar.days || []).map((day) => [day.date, day]));
    const maxSeconds = Math.max(1, calendar.max_seconds || 0);
    setText("yearTotal", fmtDuration(calendar.summary.active_seconds));
    setText("yearActiveDays", calendar.summary.active_days);
    setText("yearAverage", fmtDuration(calendar.summary.average_seconds, "compact"));
    setText("yearTopApp", calendar.summary.top_app ? displayAppName(calendar.summary.top_app) : "\u2014");
    const yearTopNode = $("#yearTopApp");
    if (yearTopNode) yearTopNode.title = calendar.summary.top_app ? appNameTitle(calendar.summary.top_app) : "";
    const monthly = Array(12).fill(0);
    for (const day of calendar.days || []) {
      if (day.active_seconds) monthly[day.month - 1] += day.active_seconds;
    }
    const maxMonth = Math.max(1, ...monthly);
    const todayMonth = calendar.today ? Number(calendar.today.slice(5, 7)) : 0;
    const monthlyGrid = $("#monthlyGrid");
    if (monthlyGrid) {
      monthlyGrid.innerHTML = monthly.map((seconds, index) => {
        const month = index + 1;
        const height = seconds ? Math.max(4, seconds / maxMonth * 100) : 0;
        return `<div class="month-item${todayMonth === month ? " current" : ""}"
        data-tip data-tip-title="${calendar.year} \u5E74 ${month} \u6708"
        data-tip-meta="${seconds ? `\u4F7F\u7528 ${esc(fmtDuration(seconds))}` : "\u6CA1\u6709\u4F7F\u7528\u8BB0\u5F55"}"
        data-tip-detail="${seconds ? "\u672C\u6708\u6BCF\u65E5\u7528\u91CF\u6C47\u603B" : "\u8FD9\u4E2A\u6708\u8FD8\u6CA1\u6709\u6570\u636E"}"
        data-tip-color="${seconds ? "#6C8FA5" : "#d8d1c0"}">
        <span class="month-bar-area"><i class="month-bar" style="height:${height.toFixed(1)}%"></i></span>
        <span class="month-label">${month}\u6708</span>
        <span class="month-value">${seconds ? fmtDuration(seconds, "compact") : "\u2014"}</span>
      </div>`;
      }).join("");
    }
    let html = "";
    for (let month = 1; month <= 12; month++) {
      const first = new Date(calendar.year, month - 1, 1);
      const daysInMonth = new Date(calendar.year, month, 0).getDate();
      const lead = (first.getDay() + 6) % 7;
      let monthSeconds = 0;
      let cells = "";
      for (let i = 0; i < lead; i++) cells += '<span class="day-cell blank"></span>';
      for (let day = 1; day <= daysInMonth; day++) {
        const iso = `${calendar.year}-${pad(month)}-${pad(day)}`;
        const info = dayMap.get(iso) || { active_seconds: 0, top_app: "", is_today: false, is_future: false };
        const seconds = info.active_seconds || 0;
        monthSeconds += seconds;
        const classes = ["day-cell"];
        if (seconds > 0) classes.push("has-data");
        if (info.is_today) classes.push("today");
        if (info.is_future) classes.push("is-future");
        if (iso === state.selectedDay) classes.push("selected");
        const top = info.top_app ? `\u6700\u5E38\u7528\uFF1A${displayAppName(info.top_app)}` : "\u6CA1\u6709\u4F7F\u7528\u8BB0\u5F55";
        cells += `<button type="button" class="${classes.join(" ")}" data-date="${iso}"
        ${info.is_future ? "disabled" : ""}
        style="${heatStyle(seconds, maxSeconds)}"
        aria-label="${esc(fmtDayLong(iso))}\uFF0C${seconds ? esc(fmtDuration(seconds)) : "\u65E0\u8BB0\u5F55"}"
        data-tip data-tip-title="${esc(fmtDayLong(iso))}"
        data-tip-meta="${seconds ? esc(fmtDuration(seconds)) : "\u6CA1\u6709\u4F7F\u7528\u8BB0\u5F55"}"
        data-tip-detail="${esc(top)}"
        data-tip-color="${info.top_app ? colorFor(info.top_app) : "#d8d1c0"}">
        ${day}${seconds ? '<i class="day-pin"></i>' : ""}
      </button>`;
      }
      html += `<div class="year-month">
      <div class="year-month-head">
        <span class="year-month-name">${months[month - 1]}</span>
        <span class="year-month-total">${monthSeconds ? fmtDuration(monthSeconds, "compact") : "\u2014"}</span>
      </div>
      <div class="mini-weekdays">${weekdays.map((d) => `<span>${d}</span>`).join("")}</div>
      <div class="mini-days">${cells}</div>
    </div>`;
    }
    grid.innerHTML = html;
  }
  function syncCalendarSelection() {
    if (!state.selectedDay) return;
    $$(".day-cell[data-date]").forEach((cell) => {
      cell.classList.toggle("selected", cell.dataset.date === state.selectedDay);
    });
  }
  async function openCalendarDay(date) {
    if (!date || date > state.today) return;
    state.selectedDay = date;
    state.period = "today";
    localStorage.setItem("timetrace.period", "today");
    await load();
    $$(".day-cell[data-date]").forEach((cell) => {
      cell.classList.toggle("selected", cell.dataset.date === date);
    });
    const timeline = $("#timeline");
    if (timeline) timeline.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // src/icons.js
  var SIMPLE_ICON_PATHS = {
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
    app: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>'
  };
  var APP_ICON_ALIASES = {
    browser: ["google chrome", "chrome", "microsoft edge", "msedge", "edge", "mozilla firefox", "firefox", "brave", "opera", "vivaldi", "safari", "arc", "chromium", "360\u6D4F\u89C8\u5668", "360\u5B89\u5168\u6D4F\u89C8\u5668", "qq\u6D4F\u89C8\u5668", "\u641C\u72D7\u6D4F\u89C8\u5668", "\u5938\u514B\u6D4F\u89C8\u5668"],
    chat: ["wechat", "weixin", "\u5FAE\u4FE1", "qq", "tim", "telegram", "whatsapp", "discord", "slack", "dingtalk", "\u9489\u9489", "\u98DE\u4E66", "feishu", "lark", "line", "signal", "skype", "messenger", "\u4F01\u4E1A\u5FAE\u4FE1", "wecom", "teams"],
    mail: ["outlook", "microsoft outlook", "foxmail", "thunderbird", "\u90AE\u7BB1", "mail", "gmail"],
    document: ["microsoft word", "winword", "word", "wps office", "wps\u6587\u5B57", "wps", "pages", "typora", "\u8BED\u96C0", "\u77F3\u58A8\u6587\u6863", "feishu docs"],
    spreadsheet: ["microsoft excel", "excel", "wps\u8868\u683C", "numbers", "google sheets", "airtable"],
    slides: ["microsoft powerpoint", "powerpoint", "powerpnt", "wps\u6F14\u793A", "keynote"],
    code: ["visual studio code", "vscode", "codium", "cursor", "visual studio", "devenv", "intellij idea", "intellij", "pycharm", "webstorm", "goland", "clion", "rider", "android studio", "sublime text", "sublime", "atom", "neovim", "vim", "emacs", "xcode", "eclipse", "zed", "trae", "windsurf", "github desktop", "notepad++", "git bash"],
    terminal: ["windows terminal", "terminal", "powershell", "cmd", "command prompt", "iterm", "warp", "alacritty", "hyper", "mobaxterm", "xshell", "putty", "tabby"],
    design: ["figma", "sketch", "adobe xd", "photoshop", "illustrator", "indesign", "affinity", "canva", "krita", "paint.net", "paintman", "clip studio", "blender", "autocad", "rhino", "3ds max", "maya", "zbrush", "procreate", "paint"],
    image: ["photos", "imageglass", "honeyview", "irfanview", "snipaste", "\u622A\u56FE", "\u622A\u56FE\u5DE5\u5177", "screenshot", "snipping tool", "\u622A\u56FE\u5DE5\u5177", "\u753B\u56FE"],
    video: ["vlc", "potplayer", "mpc-hc", "iina", "quicktime", "premiere", "davinci", "after effects", "capcut", "\u526A\u6620", "bilibili", "\u54D4\u54E9\u54D4\u54E9", "youtube", "netflix", "\u7231\u5947\u827A", "\u817E\u8BAF\u89C6\u9891", "\u4F18\u9177"],
    music: ["spotify", "apple music", "netease", "\u7F51\u6613\u4E91\u97F3\u4E50", "qq\u97F3\u4E50", "foobar", "musicbee", "aimp", "audacity", "fl studio", "ableton", "reaper"],
    game: ["steam", "epic games", "epicgameslauncher", "battle.net", "riot client", "league of legends", "valorant", "minecraft", "genshin", "\u539F\u795E", "\u5D29\u574F", "xbox", "ubisoft", "ea app", "civilization", "counter-strike", "counter strike", "dota", "world of warcraft", "fortnite", "apex legends", "pubg", "elden ring", "baldurs gate", "stardew valley", "the sims", "sims 4", "hearthstone", "overwatch", "diablo", "starfield", "cyberpunk 2077", "red dead redemption", "grand theft auto", "gta"],
    meeting: ["zoom", "google meet", "webex", "tencent meeting", "\u817E\u8BAF\u4F1A\u8BAE", "feishu meeting", "\u98DE\u4E66\u4F1A\u8BAE"],
    notes: ["notion", "obsidian", "onenote", "evernote", "\u5370\u8C61\u7B14\u8BB0", "logseq", "roam research", "craft", "bear", "flomo", "\u7B14\u8BB0", "xmind", "notepad", "\u8BB0\u4E8B\u672C"],
    folder: ["file explorer", "explorer", "\u6587\u4EF6\u8D44\u6E90\u7BA1\u7406\u5668", "finder", "total commander", "everything", "directory opus"],
    system: ["settings", "\u8BBE\u7F6E", "control panel", "\u63A7\u5236\u9762\u677F", "task manager", "\u4EFB\u52A1\u7BA1\u7406\u5668", "windows security", "computer management", "system settings", "calculator", "\u8BA1\u7B97\u5668", "todesk", "teamviewer", "anydesk", "rustdesk"],
    ai: ["chatgpt", "openai", "claude", "deepseek", "copilot", "gemini", "perplexity", "ollama", "lm studio", "mistral", "hugging face", "poe", "kimi", "\u901A\u4E49", "\u6587\u5FC3\u4E00\u8A00", "\u8C46\u5305"],
    security: ["keepass", "bitwarden", "1password", "lastpass", "nordvpn", "protonvpn", "malwarebytes", "\u706B\u7ED2", "360\u5B89\u5168", "security"],
    download: ["internet download manager", "idm", "qbittorrent", "transmission", "\u8FC5\u96F7", "thunder", "motrix", "free download manager"],
    cloud: ["dropbox", "google drive", "onedrive", "icloud", "baidu netdisk", "\u767E\u5EA6\u7F51\u76D8", "\u963F\u91CC\u4E91\u76D8", "\u5938\u514B\u7F51\u76D8", "mega", "box"],
    social: ["weibo", "\u5FAE\u535A", "twitter", "facebook", "instagram", "tiktok", "\u6296\u97F3", "\u5C0F\u7EA2\u4E66", "reddit", "linkedin"],
    time: ["\u65F6\u9685", "\u65F6\u8FF9", "nookhour", "timetrace"]
  };
  function normalizeIconKey(value) {
    return String(value || "").toLowerCase().replace(/\.exe$/, "").replace(/[^\p{L}\p{N}]+/gu, "");
  }
  var APP_ICON_LOOKUP = Object.entries(APP_ICON_ALIASES).flatMap(([type, aliases]) => aliases.map((alias) => [normalizeIconKey(alias), type])).filter(([alias]) => alias).sort((a, b) => b[0].length - a[0].length);
  function simpleIconTypeFor(app) {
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
  function currentAppIconStyle() {
    return state.data?.settings?.app_icon_style === "native" ? "native" : "simple";
  }
  function appIconStyleFor(name) {
    const overrides = state.data?.settings?.app_icon_styles || {};
    const override = overrides[name];
    if (override === "simple" || override === "native" || override === "custom") return override;
    return currentAppIconStyle();
  }
  function appIconMarkup(app, style = null) {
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

  // src/chartexpand.js
  function chartExpandText() {
    const lang = window.I18N?.current?.() || "zh";
    if (lang === "en") return { expand: "Expand chart", close: "Collapse chart", shortExpand: "Expand", shortClose: "Collapse" };
    if (lang === "ja") return { expand: "\u30B0\u30E9\u30D5\u3092\u62E1\u5927", close: "\u30B0\u30E9\u30D5\u3092\u9589\u3058\u308B", shortExpand: "\u62E1\u5927", shortClose: "\u9589\u3058\u308B" };
    return { expand: "\u653E\u5927\u56FE\u8868", close: "\u6536\u8D77\u56FE\u8868", shortExpand: "\u653E\u5927", shortClose: "\u6536\u8D77" };
  }
  function ensureChartBackdrop() {
    let backdrop = $("#chartExpandBackdrop");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.id = "chartExpandBackdrop";
      backdrop.className = "chart-expand-backdrop";
      backdrop.hidden = true;
      backdrop.addEventListener("click", closeExpandedChart);
      document.body.appendChild(backdrop);
    }
    return backdrop;
  }
  function chartStageBounds() {
    const content = document.querySelector(".bottom-grid") || document.querySelector(".main");
    const topbar = document.querySelector(".topbar");
    if (!content) return { left: 24, right: 24, top: 24, bottom: 24, height: window.innerHeight - 48 };
    const rect = content.getBoundingClientRect();
    const top = Math.max(0, topbar?.getBoundingClientRect().bottom || 0);
    const bottom = window.innerHeight;
    return {
      left: Math.max(8, rect.left),
      right: Math.max(8, window.innerWidth - rect.right),
      top,
      bottom: 0,
      height: Math.max(80, bottom - top)
    };
  }
  function applyChartStageBounds() {
    const bounds = chartStageBounds();
    const root = document.documentElement;
    root.style.setProperty("--chart-stage-left", `${bounds.left}px`);
    root.style.setProperty("--chart-stage-right", `${bounds.right}px`);
    root.style.setProperty("--chart-stage-top", `${bounds.top}px`);
    root.style.setProperty("--chart-stage-bottom", `${bounds.bottom}px`);
    root.style.setProperty("--chart-stage-height", `${bounds.height}px`);
  }
  function centerExpandedCard() {
    const card = state.expandedChart;
    if (!card) return;
    const bounds = chartStageBounds();
    const height = card.offsetHeight;
    const top = bounds.top + Math.max(0, (bounds.height - height) / 2);
    document.documentElement.style.setProperty("--chart-card-top", `${top}px`);
  }
  function installChartExpandButtons() {
    const targets = ["#timeline", "#insights", "#weekly", ".trend-card", ".candle-card", "#calendar"];
    targets.forEach((selector) => {
      const card = document.querySelector(selector);
      if (!card || card.querySelector("[data-chart-expand]")) return;
      card.classList.add("has-chart-expand");
      const head = card.querySelector(".card-head, .calendar-head, .review-head");
      if (!head) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chart-expand";
      button.dataset.chartExpand = selector;
      const copy = chartExpandText();
      button.title = copy.expand;
      button.setAttribute("aria-label", copy.expand);
      button.setAttribute("aria-expanded", "false");
      button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 3.5H3.5V7.5M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4"/></svg>';
      button.addEventListener("click", () => {
        if (state.expandedChart === card) closeExpandedChart();
        else openExpandedChart(card, button);
      });
      const children = [...head.children];
      const actions = document.createElement("div");
      actions.className = "chart-head-actions";
      children.slice(1).forEach((child) => actions.appendChild(child));
      actions.appendChild(button);
      head.appendChild(actions);
    });
  }
  function chartMotionAllowed() {
    if (document.body.classList.contains("low-memory")) return false;
    return !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  }
  function animateChartOpen(card, firstRect) {
    if (!chartMotionAllowed() || !card.animate || !firstRect) return;
    const lastRect = card.getBoundingClientRect();
    if (!lastRect.width || !lastRect.height) return;
    const scaleX = firstRect.width / lastRect.width;
    const scaleY = firstRect.height / lastRect.height;
    const dx = firstRect.left - lastRect.left;
    const dy = firstRect.top - lastRect.top;
    card.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
          opacity: 0.72
        },
        { transform: "none", opacity: 1 }
      ],
      { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }
  function animateChartClose(card, expandedRect) {
    if (!chartMotionAllowed() || !card.animate || !expandedRect || !expandedRect.width) return;
    const targetRect = card.getBoundingClientRect();
    if (!targetRect.width || !targetRect.height) return;
    const scaleX = expandedRect.width / targetRect.width;
    const scaleY = expandedRect.height / targetRect.height;
    const dx = expandedRect.left - targetRect.left;
    const dy = expandedRect.top - targetRect.top;
    card.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`, opacity: 1 },
        { transform: "none", opacity: 0.72 }
      ],
      { duration: 600, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }
    );
  }
  function openExpandedChart(card, button) {
    if (state.expandedChart === card) return;
    closeExpandedChart();
    const firstRect = card.getBoundingClientRect();
    const placeholder = document.createElement("div");
    placeholder.className = "chart-expanded-placeholder";
    placeholder.style.height = `${firstRect.height}px`;
    placeholder.setAttribute("aria-hidden", "true");
    card.parentNode.insertBefore(placeholder, card.nextSibling);
    state.chartPlaceholder = placeholder;
    applyChartStageBounds();
    const backdrop = ensureChartBackdrop();
    state.expandedChart = card;
    card.classList.add("chart-card-expanded");
    document.body.classList.add("chart-expanded-open");
    backdrop.hidden = false;
    const copy = chartExpandText();
    const expandButton = card.querySelector("[data-chart-expand]");
    if (expandButton) {
      expandButton.setAttribute("aria-expanded", "true");
      expandButton.title = copy.close;
      expandButton.setAttribute("aria-label", copy.close);
    }
    if (button) button.blur();
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
      centerExpandedCard();
      animateChartOpen(card, firstRect);
      setTimeout(centerExpandedCard, 160);
      card.focus?.({ preventScroll: true });
    });
  }
  function closeExpandedChart() {
    const card = state.expandedChart;
    if (!card) return;
    const expandedRect = card.getBoundingClientRect();
    card.classList.remove("chart-card-expanded");
    const placeholder = state.chartPlaceholder;
    state.chartPlaceholder = null;
    if (placeholder) placeholder.remove();
    state.expandedChart = null;
    document.body.classList.remove("chart-expanded-open");
    const backdrop = $("#chartExpandBackdrop");
    if (backdrop) backdrop.hidden = true;
    const copy = chartExpandText();
    const button = card.querySelector("[data-chart-expand]");
    if (button) {
      button.setAttribute("aria-expanded", "false");
      button.title = copy.expand;
      button.setAttribute("aria-label", copy.expand);
    }
    animateChartClose(card, expandedRect);
    window.dispatchEvent(new Event("resize"));
  }

  // src/appearance.js
  function appearanceFromFields() {
    const settings = state.data?.settings || {};
    const read = (id, key, fallback) => {
      const input = document.getElementById(id);
      const value = Number(input ? input.value : settings[key]);
      return Number.isFinite(value) ? value : fallback;
    };
    return {
      panel_opacity: Math.max(0, Math.min(100, read("panelOpacity", "panel_opacity", 88))),
      chrome_opacity: Math.max(0, Math.min(100, read("chromeOpacity", "chrome_opacity", 82))),
      background_veil: Math.max(0, Math.min(95, read("veilOpacity", "background_veil", 62))),
      panel_blur: Math.max(0, Math.min(30, read("panelBlur", "panel_blur", 16))),
      theme_color: state.themeColor || settings.theme_color || "#355f4d",
      theme_mode: state.themeMode || settings.theme_mode || "light",
      theme_gradient: state.themeGradient || ""
    };
  }
  function normalizeThemeGradient(value) {
    const match = /^(#[0-9a-f]{6}),(#[0-9a-f]{6})$/i.exec(String(value || ""));
    if (!match) return "";
    return `${match[1].toLowerCase()},${match[2].toLowerCase()}`;
  }
  function gradientParts(value) {
    const normalized = normalizeThemeGradient(value);
    return normalized ? normalized.split(",") : ["", ""];
  }
  function updateThemeControls() {
    const gradient = normalizeThemeGradient(state.themeGradient);
    const [gradientStart, gradientEnd] = gradientParts(gradient);
    $$(".theme-swatch").forEach((button) => {
      button.classList.toggle("active", !gradient && button.dataset.color === state.themeColor);
    });
    $$(".gradient-swatch").forEach((button) => {
      const value = `${button.dataset.gradStart},${button.dataset.gradEnd}`.toLowerCase();
      button.classList.toggle("active", gradient === value);
    });
    $$("#modeSwitch button").forEach((button) => {
      button.classList.toggle("active", button.dataset.mode === state.themeMode);
    });
    const colorInput = $("#themeColor");
    if (colorInput) colorInput.value = state.themeColor;
    const startInput = $("#gradientStart");
    const endInput = $("#gradientEnd");
    if (startInput) startInput.value = gradientStart || state.themeColor;
    if (endInput) endInput.value = gradientEnd || state.themeColor;
    const modeBtn = $("#modeBtn");
    if (modeBtn) {
      const isDark = state.themeMode === "dark";
      modeBtn.classList.toggle("is-dark", isDark);
      modeBtn.setAttribute("aria-label", isDark ? "\u5207\u6362\u5230\u767D\u5929\u6A21\u5F0F" : "\u5207\u6362\u5230\u591C\u665A\u6A21\u5F0F");
      modeBtn.title = isDark ? "\u5207\u6362\u5230\u767D\u5929\u6A21\u5F0F" : "\u5207\u6362\u5230\u591C\u665A\u6A21\u5F0F";
    }
  }
  function applyTheme(themeColor, themeMode, themeGradient = "") {
    const color = /^#[0-9a-f]{6}$/i.test(String(themeColor || "")) ? String(themeColor).toLowerCase() : "#355f4d";
    const gradient = normalizeThemeGradient(themeGradient);
    const [, gradientEnd] = gradientParts(gradient);
    const mode = themeMode === "dark" ? "dark" : "light";
    state.themeColor = color;
    state.themeMode = mode;
    state.themeGradient = gradient;
    const root = document.documentElement;
    root.style.setProperty("--theme-accent", color);
    root.style.setProperty("--theme-accent-2", gradientEnd || color);
    root.style.setProperty(
      "--theme-gradient",
      `linear-gradient(135deg, ${color}, ${gradientEnd || color})`
    );
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    try {
      localStorage.setItem("timetrace.themeColor", color);
      localStorage.setItem("timetrace.themeMode", mode);
      if (gradient) localStorage.setItem("timetrace.themeGradient", gradient);
      else localStorage.removeItem("timetrace.themeGradient");
    } catch (error) {
    }
    updateThemeControls();
  }
  function applyAppearance(settings) {
    const panel = Math.max(0, Math.min(100, Number(settings?.panel_opacity ?? 88)));
    const chrome = Math.max(0, Math.min(100, Number(settings?.chrome_opacity ?? 82)));
    const veil = Math.max(0, Math.min(95, Number(settings?.background_veil ?? 62)));
    const blur = Math.max(0, Math.min(30, Number(settings?.panel_blur ?? 16)));
    const root = document.documentElement;
    root.style.setProperty("--panel-alpha", (panel / 100).toFixed(3));
    root.style.setProperty("--chrome-alpha", (chrome / 100).toFixed(3));
    root.style.setProperty("--bg-veil", (veil / 100).toFixed(3));
    root.style.setProperty("--panel-blur", `${blur}px`);
    const panelInput = $("#panelOpacity");
    const chromeInput = $("#chromeOpacity");
    const veilInput = $("#veilOpacity");
    const blurInput = $("#panelBlur");
    if (panelInput) panelInput.value = String(panel);
    if (chromeInput) chromeInput.value = String(chrome);
    if (veilInput) veilInput.value = String(veil);
    if (blurInput) blurInput.value = String(blur);
    setText("panelOpacityValue", `${panel}%`);
    setText("chromeOpacityValue", `${chrome}%`);
    setText("veilOpacityValue", `${veil}%`);
    setText("panelBlurValue", `${blur}px`);
    if (settings && (settings.theme_color || settings.theme_mode)) {
      applyTheme(
        settings.theme_color || state.themeColor,
        settings.theme_mode || state.themeMode,
        settings.theme_gradient !== void 0 ? settings.theme_gradient : state.themeGradient
      );
    }
    const warning = $("#appearanceWarning");
    if (warning) {
      const lowContrast = panel < 12 || chrome < 12 || veil < 8;
      warning.hidden = !lowContrast;
    }
  }
  function previewAppearance() {
    const appearance = appearanceFromFields();
    applyAppearance(appearance);
    if (state.data) {
      state.data.settings = { ...state.data.settings || {}, ...appearance };
    }
    updateThemeControls();
    clearTimeout(state.appearanceTimer);
    state.appearanceTimer = setTimeout(async () => {
      try {
        const result = await postJSON("/api/settings", appearance);
        if (state.data) state.data.settings = result.settings;
      } catch (error) {
        showToast("\u5916\u89C2\u8BBE\u7F6E\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
      }
    }, 360);
  }
  function setTheme(themeColor, themeMode, themeGradient = "") {
    applyTheme(themeColor, themeMode, themeGradient);
    updateThemeControls();
    previewAppearance();
  }
  function setSidebarCollapsed(collapsed) {
    document.body.classList.toggle("sidebar-collapsed", Boolean(collapsed));
    try {
      localStorage.setItem("timetrace.sidebarCollapsed", collapsed ? "1" : "0");
    } catch (error) {
    }
    const button = $("#sidebarCollapse");
    if (button) {
      button.setAttribute("aria-expanded", collapsed ? "false" : "true");
      button.setAttribute("aria-label", collapsed ? "\u5C55\u5F00\u4FA7\u8FB9\u680F" : "\u6536\u8D77\u4FA7\u8FB9\u680F");
      button.title = collapsed ? "\u5C55\u5F00\u4FA7\u8FB9\u680F" : "\u6536\u8D77\u4FA7\u8FB9\u680F";
    }
    $$(".nav-item").forEach((item) => {
      const label = item.querySelector("span")?.textContent || "";
      item.title = collapsed ? label : "";
    });
    if (state.expandedChart) syncExpandedChartAfterLayout();
    setTimeout(() => {
      window.dispatchEvent(new Event("resize"));
      if (state.expandedChart) {
        applyChartStageBounds();
        centerExpandedCard();
      }
    }, 260);
  }
  function syncExpandedChartAfterLayout() {
    if (!state.expandedChart) return;
    const deadline = performance.now() + 340;
    const tick = () => {
      if (!state.expandedChart) return;
      applyChartStageBounds();
      centerExpandedCard();
      if (performance.now() < deadline) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // src/background.js
  function applyBackground(background) {
    state.background = background || { url: null };
    const lowMemory = LOW_MEMORY_START || state.data?.settings?.low_memory_mode === true;
    const url = background ? lowMemory ? background.low_url || background.url : background.url : null;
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
  function imageToBackgroundData(file) {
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
  async function applyChosenBackground(file) {
    if (!file) return;
    const button = $("#chooseBgBtn");
    button.disabled = true;
    const oldText = button.textContent;
    button.textContent = "\u5904\u7406\u4E2D\u2026";
    try {
      const dataUrl = await imageToBackgroundData(file);
      const result = await postJSON("/api/background", { image: dataUrl });
      applyBackground(result.background);
      if (state.data) state.data.background = result.background;
      showToast("\u80CC\u666F\u5DF2\u66F4\u6362");
    } catch (error) {
      showToast(error.message === "too large" ? "\u56FE\u7247\u592A\u5927\u4E86\uFF0C\u8BF7\u9009\u62E9 20MB \u4EE5\u5185\u7684\u56FE\u7247" : "\u56FE\u7247\u5904\u7406\u5931\u8D25\uFF0C\u8BF7\u6362\u4E00\u5F20\u8BD5\u8BD5");
    } finally {
      button.disabled = false;
      button.textContent = oldText;
      $("#bgFileInput").value = "";
    }
  }
  async function resetBackground() {
    try {
      const result = await postJSON("/api/background", { action: "remove" });
      applyBackground(result.background);
      if (state.data) state.data.background = result.background;
      showToast("\u5DF2\u6062\u590D\u9ED8\u8BA4\u80CC\u666F");
    } catch (error) {
      showToast("\u6062\u590D\u9ED8\u8BA4\u80CC\u666F\u5931\u8D25");
    }
  }

  // src/modals.js
  var confirmResolve = null;
  var confirmFocus = null;
  function anyModalOpen() {
    return ["settingsModal", "editModal", "manualModal", "appDayModal", "renameModal", "identityModal", "privacyModal", "commandPalette"].some((id) => {
      const node = document.getElementById(id);
      return node && !node.hidden;
    });
  }
  function finishConfirm(result) {
    const resolve = confirmResolve;
    if (!resolve) return;
    confirmResolve = null;
    const modal = $("#confirmModal");
    if (modal) modal.hidden = true;
    if (!anyModalOpen()) document.body.classList.remove("modal-open");
    const focus = confirmFocus;
    confirmFocus = null;
    resolve(Boolean(result));
    if (focus && focus.focus) focus.focus();
  }
  function askConfirm(options = {}) {
    if (confirmResolve) finishConfirm(false);
    const title = options.title || "\u8BF7\u786E\u8BA4";
    const message = options.message || "";
    const confirmText = options.confirmText || "\u786E\u5B9A";
    const cancelText = options.cancelText || "\u53D6\u6D88";
    const danger = options.danger !== false;
    return new Promise((resolve) => {
      confirmResolve = resolve;
      confirmFocus = document.activeElement;
      setText("confirmTitle", window.I18N?.translate?.(title) || title);
      setText("confirmMessage", window.I18N?.translate?.(message) || message);
      setText("confirmOk", window.I18N?.translate?.(confirmText) || confirmText);
      setText("confirmCancel", window.I18N?.translate?.(cancelText) || cancelText);
      $("#confirmOk").classList.toggle("danger-button", danger);
      $("#confirmModal").hidden = false;
      document.body.classList.add("modal-open");
      setTimeout(() => $("#confirmCancel").focus(), 20);
    });
  }

  // src/diagnostics.js
  var DIAG_DECISION_LABELS = {
    active: { zh: "\u8BB0\u5F55\u4E2D", en: "Active", ja: "\u8A18\u9332\u4E2D" },
    idle: { zh: "\u7A7A\u95F2/\u7CFB\u7EDF", en: "Idle/system", ja: "\u30A2\u30A4\u30C9\u30EB/\u30B7\u30B9\u30C6\u30E0" },
    grace: { zh: "\u524D\u53F0\u5207\u6362\u8FC7\u6E21", en: "Grace period", ja: "\u5207\u308A\u66FF\u3048\u7336\u4E88" },
    paused: { zh: "\u5DF2\u6682\u505C", en: "Paused", ja: "\u4E00\u6642\u505C\u6B62" },
    gap: { zh: "\u91C7\u6837\u4E2D\u65AD", en: "Sampling gap", ja: "\u30B5\u30F3\u30D7\u30EA\u30F3\u30B0\u4E2D\u65AD" }
  };
  var DIAG_REASON_LABELS = {
    active_ok: { zh: "\u524D\u53F0\u7A97\u53E3\u6709\u6548", en: "Foreground window valid", ja: "\u524D\u9762\u30A6\u30A3\u30F3\u30C9\u30A6\u6709\u52B9" },
    title_masked: { zh: "\u6807\u9898\u5DF2\u9690\u85CF", en: "Title masked", ja: "\u30BF\u30A4\u30C8\u30EB\u975E\u8868\u793A" },
    foreground_grace: { zh: "\u77ED\u6682\u65E0\u524D\u53F0\u7A97\u53E3\uFF0C\u6682\u7EED", en: "Temporary no foreground", ja: "\u4E00\u6642\u7684\u306B\u524D\u9762\u306A\u3057" },
    idle_no_foreground: { zh: "\u6CA1\u6709\u524D\u53F0\u7A97\u53E3", en: "No foreground window", ja: "\u524D\u9762\u30A6\u30A3\u30F3\u30C9\u30A6\u306A\u3057" },
    idle_input: { zh: "\u9F20\u6807\u952E\u76D8\u957F\u65F6\u95F4\u65E0\u8F93\u5165", en: "No input for a while", ja: "\u4E00\u5B9A\u6642\u9593\u5165\u529B\u306A\u3057" },
    secure_desktop: { zh: "\u5B89\u5168\u684C\u9762\uFF08UAC/\u9501\u5C4F\uFF09", en: "Secure desktop", ja: "\u30BB\u30AD\u30E5\u30A2\u30C7\u30B9\u30AF\u30C8\u30C3\u30D7" },
    ignored_process: { zh: "\u7CFB\u7EDF\u754C\u9762\uFF0C\u5DF2\u5FFD\u7565", en: "System UI ignored", ja: "\u30B7\u30B9\u30C6\u30E0UI\u3092\u7121\u8996" },
    private_app: { zh: "\u5DF2\u6392\u9664\u7684\u79C1\u5BC6\u5E94\u7528", en: "Private app excluded", ja: "\u9664\u5916\u30A2\u30D7\u30EA" },
    sensitive_title: { zh: "\u654F\u611F\u6807\u9898\uFF0C\u5DF2\u5FFD\u7565", en: "Sensitive title ignored", ja: "\u6A5F\u5BC6\u30BF\u30A4\u30C8\u30EB\u3092\u7121\u8996" },
    paused: { zh: "\u8BB0\u5F55\u5DF2\u6682\u505C", en: "Recording paused", ja: "\u8A18\u9332\u4E00\u6642\u505C\u6B62" },
    sampling_gap: { zh: "\u91C7\u6837\u4E2D\u65AD\uFF08\u4F11\u7720/\u5361\u987F\uFF09", en: "Sampling gap", ja: "\u30B5\u30F3\u30D7\u30EA\u30F3\u30B0\u4E2D\u65AD" }
  };
  var DIAG_DESKTOP_LABELS = {
    default: { zh: "\u9ED8\u8BA4\u684C\u9762", en: "Default desktop", ja: "\u901A\u5E38\u30C7\u30B9\u30AF\u30C8\u30C3\u30D7" },
    winlogon: { zh: "\u5B89\u5168\u684C\u9762", en: "Secure desktop", ja: "\u30BB\u30AD\u30E5\u30A2\u30C7\u30B9\u30AF\u30C8\u30C3\u30D7" },
    unknown: { zh: "\u672A\u77E5", en: "Unknown", ja: "\u4E0D\u660E" }
  };
  function diagnosticLanguage() {
    const language = state.data?.settings?.language || window.I18N && I18N.current() || "zh";
    return ["zh", "en", "ja"].includes(language) ? language : "zh";
  }
  function diagnosticLabel(table, key, fallback = "") {
    const language = diagnosticLanguage();
    const entry = table[key];
    return entry ? entry[language] || entry.zh : fallback || key || "\u2014";
  }
  function escapeDiagnostic(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }
  function diagnosticClock(timestamp) {
    const number = Number(timestamp);
    if (!Number.isFinite(number) || number <= 0) return "\u2014";
    return new Date(number * 1e3).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  function diagnosticDesktop(value) {
    return diagnosticLabel(DIAG_DESKTOP_LABELS, String(value || "unknown").toLowerCase(), String(value || ""));
  }
  function renderDiagnostics(data) {
    const currentBox = $("#diagnosticsCurrent");
    const listBox = $("#diagnosticsList");
    if (!currentBox || !listBox) return;
    const current = data?.current;
    const enabled = data?.enabled !== false;
    if (!enabled) {
      currentBox.innerHTML = '<span class="diagnostics-empty">\u8BCA\u65AD\u8BB0\u5F55\u5DF2\u5173\u95ED</span>';
      listBox.innerHTML = "";
      return;
    }
    if (!current) {
      currentBox.innerHTML = '<span class="diagnostics-empty">\u8FD8\u6CA1\u6709\u91C7\u6837\u8BB0\u5F55\uFF0C\u7A0D\u7B49\u51E0\u79D2\u518D\u5237\u65B0</span>';
      listBox.innerHTML = "";
      return;
    }
    const decision = String(current.decision || "idle");
    const statusClass = decision === "active" ? "" : decision === "grace" ? "warn" : "bad";
    const resolution = current.resolution || {};
    const resolutionText = resolution.resolved ? `UWP \u89E3\u6790\uFF1A${resolution.frame_exe || "ApplicationFrameHost"} \u2192 ${current.exe || "\u2014"}\uFF08${resolution.child_class || "CoreWindow"}\uFF09` : "\u666E\u901A Win32 \u7A97\u53E3\uFF0C\u65E0\u9700 UWP \u89E3\u6790";
    currentBox.innerHTML = `
    <div class="diagnostics-current-head">
      <strong>${escapeDiagnostic(current.app || "\u5F53\u524D\u6CA1\u6709\u8BB0\u5F55\u5E94\u7528")}</strong>
      <span class="diagnostics-badge ${statusClass}">${escapeDiagnostic(diagnosticLabel(DIAG_DECISION_LABELS, decision, decision))}</span>
    </div>
    <div class="diagnostics-grid">
      <div><span>\u524D\u53F0\u7A97\u53E3</span><b title="${escapeDiagnostic(current.title || "")}">${escapeDiagnostic(current.title || "\u2014")}</b></div>
      <div><span>\u8FDB\u7A0B</span><b title="${escapeDiagnostic(current.exe || "")}">${escapeDiagnostic(current.exe || "\u2014")}</b></div>
      <div><span>\u53D1\u5E03\u8005 / \u7B7E\u540D</span><b title="${escapeDiagnostic(current.identity_evidence?.publisher || "")}">${escapeDiagnostic(current.identity_evidence?.publisher || "\u2014")} \xB7 ${escapeDiagnostic(current.identity_evidence?.signature || "\u2014")}</b></div>
      <div><span>\u7B7E\u540D\u4E3B\u4F53</span><b title="${escapeDiagnostic(current.identity_evidence?.signer || "")}">${escapeDiagnostic(current.identity_evidence?.signer || "\u2014")}</b></div>
      <div><span>\u8BC6\u522B\u6765\u6E90</span><b>${escapeDiagnostic(current.identity_source || "\u2014")} / ${escapeDiagnostic(current.identity_confidence ?? 0)}</b></div>
      <div><span>PID / HWND</span><b>${escapeDiagnostic(current.pid || "\u2014")} / ${escapeDiagnostic(current.hwnd || "\u2014")}</b></div>
      <div><span>\u5224\u5B9A\u539F\u56E0</span><b>${escapeDiagnostic(diagnosticLabel(DIAG_REASON_LABELS, current.reason_code, current.reason_code || "\u2014"))}</b></div>
      <div><span>\u8F93\u5165\u684C\u9762</span><b>${escapeDiagnostic(diagnosticDesktop(current.desktop))}</b></div>
      <div><span>\u4F1A\u8BDD / \u7F29\u653E</span><b>${current.remote_session ? "\u8FDC\u7A0B" : "\u672C\u5730"} \xB7 ${escapeDiagnostic(current.dpi || 96)} DPI</b></div>
      <div><span>\u6743\u9650 / \u5168\u5C4F</span><b>${current.elevated === true ? "\u7BA1\u7406\u5458" : current.elevated === false ? "\u666E\u901A" : "\u672A\u77E5"} \xB7 ${current.fullscreen ? "\u5168\u5C4F" : "\u7A97\u53E3"}</b></div>
      <div><span>\u7A7A\u95F2</span><b>${escapeDiagnostic(Math.round(Number(current.idle) || 0))} \u79D2</b></div>
      <div><span>\u6700\u8FD1\u91C7\u6837</span><b>${escapeDiagnostic(diagnosticClock(current.ts))}</b></div>
      <div><span>\u8BCA\u65AD\u8BB0\u5F55</span><b>${escapeDiagnostic(data.stats?.files ?? 0)} \u4E2A\u6587\u4EF6 \xB7 ${escapeDiagnostic(data.stats?.memory_samples ?? 0)} \u6761\u5185\u5B58</b></div>
    </div>
    <div class="diagnostics-resolution">${escapeDiagnostic(resolutionText)}</div>
    <div class="diagnostics-identity-actions"><button class="setting-tool compact" id="diagnosticsIdentityFix" type="button">\u7EA0\u6B63\u8BC6\u522B</button></div>`;
    $("#diagnosticsIdentityFix")?.addEventListener("click", () => openIdentityCorrection(current));
    const samples = Array.isArray(data.samples) ? data.samples : [];
    if (!samples.length) {
      listBox.innerHTML = '<span class="diagnostics-empty">\u8FD9\u4E2A\u65F6\u95F4\u8303\u56F4\u5185\u6CA1\u6709\u91C7\u6837</span>';
      return;
    }
    const rows = samples.slice(0, 120).map((row) => {
      const rowDecision = String(row.decision || "idle");
      return `<div class="diagnostics-row">
      <span>${escapeDiagnostic(diagnosticClock(row.ts))}</span>
      <span class="decision ${escapeDiagnostic(rowDecision)}">${escapeDiagnostic(diagnosticLabel(DIAG_DECISION_LABELS, rowDecision, rowDecision))}</span>
      <b title="${escapeDiagnostic(row.app || row.exe || "")}">${escapeDiagnostic(row.app || row.exe || "\u2014")}</b>
      <span title="${escapeDiagnostic(row.reason_code || "")}">${escapeDiagnostic(diagnosticLabel(DIAG_REASON_LABELS, row.reason_code, row.reason_code || "\u2014"))}</span>
      <span>${escapeDiagnostic(diagnosticDesktop(row.desktop))}</span>
      <span>${escapeDiagnostic(Math.round(Number(row.idle) || 0))}s</span>
    </div>`;
    }).join("");
    listBox.innerHTML = `<div class="diagnostics-row diagnostics-row-head">
    <span>\u65F6\u95F4</span><span>\u5224\u5B9A</span><span>\u5E94\u7528</span><span>\u539F\u56E0</span><span>\u684C\u9762</span><span>\u7A7A\u95F2</span>
  </div>${rows}`;
  }
  async function loadIdentityMappings() {
    const box = $("#identityMappings");
    if (!box) return;
    try {
      const response = await fetch("/api/app-identity", {
        cache: "no-store",
        headers: { "X-Timenook": API_TOKEN }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      renderIdentityMappings(Array.isArray(data.mappings) ? data.mappings : []);
    } catch (error) {
      box.innerHTML = '<span class="diagnostics-empty">\u7EA0\u6B63\u8BB0\u5F55\u52A0\u8F7D\u5931\u8D25</span>';
    }
  }
  function renderIdentityMappings(mappings) {
    const box = $("#identityMappings");
    if (!box) return;
    if (!mappings.length) {
      box.innerHTML = '<span class="diagnostics-empty">\u8FD8\u6CA1\u6709\u7EA0\u6B63\u8BB0\u5F55</span>';
      return;
    }
    box.innerHTML = mappings.map((mapping) => `
    <div class="identity-mapping-row">
      <div><b>${escapeDiagnostic(mapping.display_name || mapping.app_id || "\u2014")}</b><span>${escapeDiagnostic(mapping.kind || "")} \xB7 ${escapeDiagnostic(mapping.value || "")}</span></div>
      <button class="setting-tool compact" type="button" data-identity-remove data-kind="${escapeDiagnostic(mapping.kind || "")}" data-value="${escapeDiagnostic(mapping.value || "")}">\u5220\u9664</button>
    </div>`).join("");
  }
  async function exportIdentityMappings() {
    try {
      const response = await fetch("/api/app-identity/export", {
        cache: "no-store",
        headers: { "X-Timenook": API_TOKEN }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "nookhour-app-identity.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1e3);
      showToast("\u7EA0\u6B63\u8BB0\u5F55\u5DF2\u5BFC\u51FA");
    } catch (error) {
      showToast("\u5BFC\u51FA\u7EA0\u6B63\u8BB0\u5F55\u5931\u8D25");
    }
  }
  async function removeIdentityMapping(kind, value) {
    if (!kind || !value) return;
    try {
      await postJSON("/api/app-identity", { action: "remove", kind, value });
      state.appUsageLoaded = false;
      await loadIdentityMappings();
      showToast("\u5DF2\u5220\u9664\u7EA0\u6B63\u8BB0\u5F55");
    } catch (error) {
      showToast("\u5220\u9664\u7EA0\u6B63\u8BB0\u5F55\u5931\u8D25");
    }
  }
  async function loadDiagnostics() {
    if (state.settingsTab !== "diagnostics") return;
    try {
      const response = await fetch(`/api/diagnostics?range=${state.diagnosticsRange}&limit=120`, {
        cache: "no-store",
        headers: { "X-Timenook": API_TOKEN }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      state.diagnosticsData = data;
      renderDiagnostics(data);
    } catch (error) {
      state.diagnosticsData = null;
      renderDiagnostics({ current: null, enabled: true, samples: [] });
    }
  }
  function stopDiagnosticsPolling() {
    if (state.diagnosticsTimer) {
      clearInterval(state.diagnosticsTimer);
      state.diagnosticsTimer = null;
    }
  }
  function syncDiagnosticsPolling() {
    const open = state.modalOpen && !$("#settingsModal")?.hidden && state.settingsTab === "diagnostics";
    if (!open) {
      stopDiagnosticsPolling();
      return;
    }
    loadDiagnostics();
    if (!state.diagnosticsTimer) {
      state.diagnosticsTimer = setInterval(loadDiagnostics, 2e3);
    }
  }
  function diagnosticReportText() {
    const data = state.diagnosticsData;
    if (!data?.current) return "\u65F6\u9685\u8BCA\u65AD\u62A5\u544A\n\n\u5F53\u524D\u6CA1\u6709\u8BCA\u65AD\u6570\u636E\u3002";
    const current = data.current;
    const lines = [
      "\u65F6\u9685\u8BCA\u65AD\u62A5\u544A",
      `\u751F\u6210\u65F6\u95F4\uFF1A${(/* @__PURE__ */ new Date()).toLocaleString()}`,
      `\u5F53\u524D\u5224\u5B9A\uFF1A${diagnosticLabel(DIAG_DECISION_LABELS, current.decision, current.decision)}`,
      `\u539F\u56E0\uFF1A${diagnosticLabel(DIAG_REASON_LABELS, current.reason_code, current.reason_code)}`,
      `\u5E94\u7528\uFF1A${current.app || "\u2014"}`,
      `\u8FDB\u7A0B\uFF1A${current.exe || "\u2014"}`,
      `\u7A97\u53E3\u6807\u9898\uFF1A${current.title || "\u2014"}`,
      `PID/HWND\uFF1A${current.pid || "\u2014"} / ${current.hwnd || "\u2014"}`,
      `\u8F93\u5165\u684C\u9762\uFF1A${diagnosticDesktop(current.desktop)}`,
      `\u7A7A\u95F2\uFF1A${Math.round(Number(current.idle) || 0)} \u79D2`,
      `\u6700\u8FD1\u91C7\u6837\uFF1A${diagnosticClock(current.ts)}`,
      `UWP \u89E3\u6790\uFF1A${current.resolution?.resolved ? "\u662F" : "\u5426"}`,
      "",
      "\u6700\u8FD1\u91C7\u6837\uFF1A",
      ...(data.samples || []).slice(0, 60).map((row) => `${diagnosticClock(row.ts)}  ${diagnosticLabel(DIAG_DECISION_LABELS, row.decision, row.decision)}  ${row.app || "\u2014"}  ${diagnosticLabel(DIAG_REASON_LABELS, row.reason_code, row.reason_code)}`)
    ];
    return lines.join("\n");
  }
  async function copyDiagnosticReport() {
    const text = diagnosticReportText();
    try {
      await navigator.clipboard.writeText(text);
      showToast("\u8BCA\u65AD\u62A5\u544A\u5DF2\u590D\u5236");
    } catch (error) {
      showToast("\u590D\u5236\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u526A\u8D34\u677F\u6743\u9650");
    }
  }
  async function exportDiagnostics() {
    try {
      const response = await fetch("/api/diagnostics/export", { headers: { "X-Timenook": API_TOKEN } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `nookhour-diagnostics-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 19).replace(/[:T]/g, "-")}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 2e3);
      showToast("\u8BCA\u65AD\u5305\u5DF2\u5BFC\u51FA");
    } catch (error) {
      showToast("\u5BFC\u51FA\u8BCA\u65AD\u5305\u5931\u8D25");
    }
  }
  function openIdentityCorrection(current) {
    const evidence = current?.identity_evidence || {};
    const fileName2 = (value) => String(value || "").split(/[\\/]/).pop();
    const options = {
      exe: fileName2(current?.exe) || evidence.exe || "",
      parent_exe: fileName2(current?.resolution?.frame_exe) || evidence.parent_exe || "",
      window_class: evidence.window_class || current?.resolution?.child_class || ""
    };
    if (!options.exe && !options.parent_exe && !options.window_class) {
      showToast("\u5F53\u524D\u6CA1\u6709\u53EF\u7ED1\u5B9A\u7684\u8FDB\u7A0B\u4FE1\u606F");
      return;
    }
    state.identityTarget = { options };
    $("#identityProcess").textContent = `\u5F53\u524D\u8FDB\u7A0B\uFF1A${current?.exe || "\u2014"}`;
    $("#identityName").value = String(current?.app || "\u672A\u77E5\u5E94\u7528");
    $("#identityKind").value = "exe";
    $("#identityValue").value = options.exe || options.parent_exe || options.window_class;
    $("#identityModal").hidden = false;
    document.body.classList.add("modal-open");
    requestAnimationFrame(() => $("#identityName").focus());
  }
  function closeIdentityCorrection() {
    const modal = $("#identityModal");
    if (modal) modal.hidden = true;
    state.identityTarget = null;
    if (!anyModalOpen()) document.body.classList.remove("modal-open");
  }
  function syncIdentityValue() {
    const target = state.identityTarget;
    if (!target) return;
    const kind = $("#identityKind").value;
    $("#identityValue").value = target.options[kind] || "";
  }
  async function saveIdentityCorrection() {
    const target = state.identityTarget;
    if (!target) return;
    const display = $("#identityName").value.trim().slice(0, 60);
    const kind = $("#identityKind").value;
    const value = $("#identityValue").value.trim().slice(0, 240);
    if (!display) {
      showToast("\u8BF7\u586B\u5199\u5E94\u7528\u540D\u79F0");
      return;
    }
    if (!value) {
      showToast("\u8BF7\u586B\u5199\u5339\u914D\u503C");
      return;
    }
    const button = $("#identitySave");
    button.disabled = true;
    try {
      const slug = value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "");
      await postJSON("/api/app-identity", {
        kind,
        value,
        app_id: `user.${slug || "app"}`,
        display_name: display
      });
      closeIdentityCorrection();
      state.appUsageLoaded = false;
      await load({ silent: true });
      await loadIdentityMappings();
      showToast(`\u5DF2\u8BB0\u4F4F\u300C${display}\u300D`);
    } catch (error) {
      console.error("identity correction failed", error);
      showToast("\u5E94\u7528\u8BC6\u522B\u4FDD\u5B58\u5931\u8D25");
    } finally {
      button.disabled = false;
    }
  }

  // src/candles.js
  var CANDLE_TEXT = {
    zh: {
      total: "\u5168\u5929",
      blocks: "6 \u5C0F\u65F6\u6BB5",
      empty: "\u8FD8\u6CA1\u6709\u8DB3\u591F\u7684\u6570\u636E\u751F\u6210 K \u7EBF",
      intensitySub: "\u5F00\u76D8 = 00\u201306 \u65F6\uFF0C\u6536\u76D8 = 18\u201324 \u65F6\uFF1B\u9AD8\u4F4E = \u56DB\u4E2A 6 \u5C0F\u65F6\u6BB5\u4E2D\u7684\u6700\u9AD8 / \u6700\u4F4E\u3002\u60AC\u505C\u67E5\u770B\u5168\u5929\u603B\u91CF\u3002",
      totalSub: "\u5F00\u76D8 = \u524D\u4E00\u65E5\u603B\u65F6\u957F\uFF0C\u6536\u76D8 = \u5F53\u65E5\u603B\u65F6\u957F\uFF1B\u76F4\u63A5\u770B\u6BCF\u65E5\u603B\u65F6\u957F\u7684\u6DA8\u8DCC\u3002",
      firstBlock: "\u7B2C\u4E00\u6BB5",
      lastBlock: "\u6700\u540E\u6BB5",
      prevDay: "\u524D\u4E00\u65E5",
      today: "\u5F53\u65E5",
      legendUpFirst: "\u6700\u540E\u4E00\u6BB5\u4E0D\u4F4E\u4E8E\u7B2C\u4E00\u6BB5",
      legendDownFirst: "\u6700\u540E\u4E00\u6BB5\u5C11\u4E8E\u7B2C\u4E00\u6BB5",
      legendUpTotal: "\u5F53\u65E5\u4E0D\u4F4E\u4E8E\u524D\u4E00\u65E5",
      legendDownTotal: "\u5F53\u65E5\u5C11\u4E8E\u524D\u4E00\u65E5",
      legendNoteIntensity: "\u6982\u5FF5\u7248 \xB7 \u6309 6 \u5C0F\u65F6\u65F6\u6BB5\u62C6\u5206",
      legendNoteTotal: "\u6982\u5FF5\u7248 \xB7 \u6BCF\u65E5\u603B\u91CF\u6DA8\u8DCC",
      titleIntraday: "\u4F7F\u7528\u5206\u65F6 K \u7EBF",
      titleMulti: "\u6BCF\u65E5\u4F7F\u7528 K \u7EBF",
      intradaySub: "\u6BCF 15 \u5206\u949F\u4E00\u6839\u8721\u70DB\uFF1B\u5F00/\u6536 = \u9996/\u672B 5 \u5206\u949F\uFF0C\u9AD8\u4F4E = 5 \u5206\u949F\u6BB5\u6700\u9AD8/\u6700\u4F4E\u3002\u60AC\u505C\u67E5\u770B\u65F6\u6BB5\u3002",
      intradayLegendUp: "\u5C3E\u6BB5\u4E0D\u4F4E\u4E8E\u9996\u6BB5",
      intradayLegendDown: "\u5C3E\u6BB5\u5C11\u4E8E\u9996\u6BB5",
      intradayLegendNote: "\u6982\u5FF5\u7248 \xB7 \u5F53\u65E5 15 \u5206\u949F\u5206\u65F6",
      titleIntradayLine: "\u4F7F\u7528\u5206\u65F6\u8D70\u52BF",
      intradayLineSub: "\u7EFF\u8272\u66F2\u7EBF = \u5F53\u5929\u7D2F\u8BA1\u4F7F\u7528\uFF1B\u6A59\u8272\u66F2\u7EBF = \u6BCF 15 \u5206\u949F\u4F7F\u7528\u91CF\uFF08\u4ECE 0 \u57FA\u7EBF\u8D77\uFF09\u3002\u60AC\u505C\u67E5\u770B\u65F6\u6BB5\u3002",
      intradayLineLegendUp: "\u7D2F\u8BA1\u4F7F\u7528",
      intradayLineLegendDown: "15 \u5206\u949F\u7528\u91CF",
      intradayLineLegendNote: "\u6982\u5FF5\u7248 \xB7 \u5F53\u65E5\u5206\u65F6\u8D70\u52BF",
      categoryTitle: "\u6BCF\u65E5\u5206\u7C7B\u6784\u6210",
      peakLabel: "\u5CF0\u503C\u65E5",
      focusLabel: "\u672C\u671F\u4E13\u6CE8\u7387",
      focusNote: "\u5DE5\u4F5C + \u5B66\u4E60",
      mainApp: "\u4E3B\u8981",
      categoryHint: "\u4E0B\u65B9\u8272\u6761 = \u6BCF\u65E5\u5206\u7C7B\u6784\u6210\u3002"
    },
    en: {
      total: "Total",
      blocks: "6h blocks",
      empty: "Not enough data for a candle chart yet",
      intensitySub: "Open = 00\u201306, close = 18\u201324; high/low = busiest / quietest 6-hour block. Hover for the full-day total.",
      totalSub: "Open = previous day's total, close = today's total; view the daily-total change directly.",
      firstBlock: "First block",
      lastBlock: "Last block",
      prevDay: "Previous",
      today: "Today",
      legendUpFirst: "Last block \u2265 first block",
      legendDownFirst: "Last block < first block",
      legendUpTotal: "Today \u2265 previous day",
      legendDownTotal: "Today < previous day",
      legendNoteIntensity: "Concept view \xB7 split into 6-hour blocks",
      legendNoteTotal: "Concept view \xB7 daily-total change",
      titleIntraday: "Intraday K-line",
      titleMulti: "Daily usage K-line",
      intradaySub: "One candle every 15 minutes; open/close = first/last 5 minutes, high/low = 5-minute extremes. Hover for details.",
      intradayLegendUp: "Last 5m \u2265 first 5m",
      intradayLegendDown: "Last 5m < first 5m",
      intradayLegendNote: "Concept view \xB7 15-minute intraday",
      titleIntradayLine: "Intraday usage trend",
      intradayLineSub: "Green = cumulative usage; orange = usage per 15 minutes from a zero baseline. Hover for details.",
      intradayLineLegendUp: "Cumulative",
      intradayLineLegendDown: "15-min usage",
      intradayLineLegendNote: "Concept view \xB7 intraday trend",
      categoryTitle: "Daily category mix",
      peakLabel: "Peak day",
      focusLabel: "Focus ratio",
      focusNote: "Work + learning",
      mainApp: "Top",
      categoryHint: "Bars below = daily category mix."
    },
    ja: {
      total: "\u5168\u4F53",
      blocks: "6\u6642\u9593\u30D6\u30ED\u30C3\u30AF",
      empty: "K\u7DDA\u3092\u4F5C\u6210\u3059\u308B\u305F\u3081\u306E\u30C7\u30FC\u30BF\u304C\u307E\u3060\u3042\u308A\u307E\u305B\u3093",
      intensitySub: "\u59CB\u5024\uFF1D00\u201306\u6642\u3001\u7D42\u5024\uFF1D18\u201324\u6642\u3002\u9AD8\u5024\u30FB\u5B89\u5024\uFF1D4\u3064\u306E6\u6642\u9593\u30D6\u30ED\u30C3\u30AF\u306E\u6700\u5927\uFF0F\u6700\u5C0F\u3002\u30DB\u30D0\u30FC\u30671\u65E5\u306E\u5408\u8A08\u3092\u8868\u793A\u3002",
      totalSub: "\u59CB\u5024\uFF1D\u524D\u65E5\u306E\u5408\u8A08\u3001\u7D42\u5024\uFF1D\u5F53\u65E5\u306E\u5408\u8A08\u30021\u65E5\u306E\u5408\u8A08\u6642\u9593\u306E\u5909\u5316\u3092\u8868\u793A\u3057\u307E\u3059\u3002",
      firstBlock: "\u6700\u521D\u306E\u30D6\u30ED\u30C3\u30AF",
      lastBlock: "\u6700\u5F8C\u306E\u30D6\u30ED\u30C3\u30AF",
      prevDay: "\u524D\u65E5",
      today: "\u5F53\u65E5",
      legendUpFirst: "\u6700\u5F8C\u306E\u30D6\u30ED\u30C3\u30AF\u304C\u6700\u521D\u4EE5\u4E0A",
      legendDownFirst: "\u6700\u5F8C\u306E\u30D6\u30ED\u30C3\u30AF\u304C\u6700\u521D\u672A\u6E80",
      legendUpTotal: "\u5F53\u65E5\u304C\u524D\u65E5\u4EE5\u4E0A",
      legendDownTotal: "\u5F53\u65E5\u304C\u524D\u65E5\u672A\u6E80",
      legendNoteIntensity: "\u30B3\u30F3\u30BB\u30D7\u30C8\u7248\u30FB6\u6642\u9593\u30D6\u30ED\u30C3\u30AF\u5358\u4F4D",
      legendNoteTotal: "\u30B3\u30F3\u30BB\u30D7\u30C8\u7248\u30FB1\u65E5\u306E\u5408\u8A08\u306E\u5909\u5316",
      titleIntraday: "\u5F53\u65E5\u5206\u8DB3 K\u7DDA",
      titleMulti: "\u65E5\u5225\u4F7F\u7528 K\u7DDA",
      intradaySub: "15\u5206\u3054\u3068\u306B1\u672C\u3002\u59CB\u5024\u30FB\u7D42\u5024\uFF1D\u6700\u521D\uFF0F\u6700\u5F8C\u306E5\u5206\u3001\u9AD8\u5024\u30FB\u5B89\u5024\uFF1D5\u5206\u9593\u306E\u6700\u5927\uFF0F\u6700\u5C0F\u3002\u30DB\u30D0\u30FC\u3067\u8A73\u7D30\u3002",
      intradayLegendUp: "\u6700\u5F8C\u306E5\u5206\u304C\u6700\u521D\u4EE5\u4E0A",
      intradayLegendDown: "\u6700\u5F8C\u306E5\u5206\u304C\u6700\u521D\u672A\u6E80",
      intradayLegendNote: "\u30B3\u30F3\u30BB\u30D7\u30C8\u7248\u30FB\u5F53\u65E515\u5206\u8DB3",
      titleIntradayLine: "\u5F53\u65E5\u306E\u4F7F\u7528\u63A8\u79FB",
      intradayLineSub: "\u7DD1\uFF1D\u5F53\u65E5\u306E\u7D2F\u8A08\u4F7F\u7528\u3001\u30AA\u30EC\u30F3\u30B8\uFF1D15\u5206\u3054\u3068\u306E\u4F7F\u7528\u91CF\uFF080\u304B\u3089\uFF09\u3002\u30DB\u30D0\u30FC\u3067\u8A73\u7D30\u3002",
      intradayLineLegendUp: "\u7D2F\u8A08\u4F7F\u7528",
      intradayLineLegendDown: "15\u5206\u306E\u4F7F\u7528\u91CF",
      intradayLineLegendNote: "\u30B3\u30F3\u30BB\u30D7\u30C8\u7248\u30FB\u5F53\u65E5\u306E\u63A8\u79FB",
      categoryTitle: "\u65E5\u5225\u30AB\u30C6\u30B4\u30EA\u69CB\u6210",
      peakLabel: "\u30D4\u30FC\u30AF\u65E5",
      focusLabel: "\u96C6\u4E2D\u7387",
      focusNote: "\u4ED5\u4E8B + \u5B66\u7FD2",
      mainApp: "\u4E3B\u306A",
      categoryHint: "\u4E0B\u306E\u8272\u30D0\u30FC\uFF1D\u65E5\u5225\u30AB\u30C6\u30B4\u30EA\u69CB\u6210\u3002"
    }
  };
  function candleText() {
    return CANDLE_TEXT[reviewLang()] || CANDLE_TEXT.zh;
  }
  function candleDateLabel(dateString) {
    const locale = reviewLang() === "en" ? "en-US" : reviewLang() === "ja" ? "ja-JP" : "zh-CN";
    return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", weekday: "short" }).format(parseLocalDate(dateString));
  }
  async function loadCandles() {
    if (state.candleLoading) return;
    const request = ++state.candleRequest;
    const requestedDay2 = state.selectedDay;
    state.candleLoading = true;
    try {
      const params2 = new URLSearchParams({ days: String(state.candleDays), day: requestedDay2 });
      const response = await fetch(`/api/usage-candles?${params2}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (request !== state.candleRequest) return;
      state.candleData = Array.isArray(payload.candles) ? payload.candles : [];
      state.candleDay = requestedDay2;
      renderCandles(state.candleData);
    } catch (error) {
      if (request === state.candleRequest) {
        $("#candleChart").innerHTML = `<div class="candle-empty">${esc(candleText().empty)}</div>`;
      }
    } finally {
      if (request === state.candleRequest) {
        state.candleLoading = false;
        if (requestedDay2 !== state.selectedDay) loadCandles();
      }
    }
  }
  function updateCandleControls() {
    const intraday = state.candleMode === "intraday";
    const copy = candleText();
    const metric = $("#candleMetricGroup");
    const range = $("#candleRangeGroup");
    const style = $("#candleStyleGroup");
    if (metric) metric.hidden = intraday;
    if (range) range.hidden = intraday;
    if (style) style.hidden = !intraday;
    setText("candleTitle", intraday ? state.intradayStyle === "candle" ? copy.titleIntraday : copy.titleIntradayLine : copy.titleMulti);
    setText("candleEyebrow", intraday ? state.intradayStyle === "candle" ? "INTRADAY CANDLES" : "INTRADAY TREND" : "DAILY CANDLES");
  }
  async function loadIntraday() {
    if (state.intradayLoading) return;
    const request = ++state.intradayRequest;
    const requestedDay2 = state.selectedDay;
    state.intradayLoading = true;
    try {
      const params2 = new URLSearchParams({ day: requestedDay2, minutes: "15", sub: "5" });
      const response = await fetch(`/api/usage-intraday?${params2}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (request !== state.intradayRequest) return;
      state.intradayData = Array.isArray(payload.candles) ? payload.candles : [];
      state.intradayDay = requestedDay2;
      renderIntraday(state.intradayData);
    } catch (error) {
      if (request === state.intradayRequest) {
        $("#candleChart").innerHTML = `<div class="candle-empty">${esc(candleText().empty)}</div>`;
      }
    } finally {
      if (request === state.intradayRequest) {
        state.intradayLoading = false;
        if (requestedDay2 !== state.selectedDay && state.candleMode === "intraday") loadIntraday();
      }
    }
  }
  function intradayTime(seconds) {
    const total = Math.max(0, Number(seconds) || 0);
    return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total % 3600 / 60))}`;
  }
  function renderIntraday(candles) {
    const breakdown = $("#candleBreakdown");
    if (breakdown) breakdown.hidden = true;
    if (state.intradayStyle !== "candle") {
      renderIntradayLine(candles);
      return;
    }
    renderIntradayCandles(candles);
  }
  function renderIntradayCandles(candles) {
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
    chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="\u5F53\u65E5\u4F7F\u7528\u5206\u65F6 K \u7EBF">
    <g class="candle-grid">${lines.filter((line) => line.startsWith("<line")).join("")}</g>
    <g class="candle-labels">${lines.filter((line) => line.startsWith("<text")).join("")}</g>
    <g class="candle-series">${lines.filter((line) => line.startsWith("<g")).join("")}</g>
  </svg>`;
  }
  function renderIntradayLine(candles) {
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
        start_seconds: Number(candle.start_seconds) || 0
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
    chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="\u5F53\u65E5\u4F7F\u7528\u5206\u65F6\u8D70\u52BF">
    <g class="candle-grid">${parts.filter((part) => part.startsWith("<line")).join("")}</g>
    <g class="candle-labels">${parts.filter((part) => part.startsWith("<text")).join("")}</g>
    <g class="candle-series">${parts.filter((part) => part.startsWith("<path")).join("")}</g>
    <g class="candle-hits">${parts.filter((part) => part.startsWith("<g")).join("")}</g>
  </svg>`;
  }
  function showIntradayTooltip(index, event) {
    const candle = state.intradayData?.[index];
    const tip = $("#candleTooltip");
    const wrap = $(".candle-chart-wrap");
    if (!candle || !tip || !wrap) return;
    const start = Number(candle.start_seconds) || 0;
    if (state.intradayStyle !== "candle") {
      const point = state.intradayCumulative?.[index];
      tip.innerHTML = `<strong>${intradayTime(start)} \u2013 ${intradayTime(start + 900)}</strong>
      <span>\u672C\u6BB5\u4F7F\u7528\uFF1A${esc(fmtDuration(Number(candle.total) || 0))}</span>
      <span>\u7D2F\u8BA1\u5230\u6B64\u523B\uFF1A${esc(fmtDuration(Number(point?.cumulative) || 0))}</span>`;
    } else {
      tip.innerHTML = `<strong>${intradayTime(start)} \u2013 ${intradayTime(start + 900)}</strong>
      <span>\u672C\u6BB5\u4F7F\u7528\uFF1A${esc(fmtDuration(Number(candle.total) || 0))}</span>
      <span>\u9996 5 \u5206 ${esc(fmtDuration(Number(candle.open) || 0, "compact"))} \xB7 \u672B 5 \u5206 ${esc(fmtDuration(Number(candle.close) || 0, "compact"))}</span>
      <small>5 \u5206\u949F\u9AD8/\u4F4E\uFF1A${esc(fmtDuration(Number(candle.high) || 0, "compact"))} / ${esc(fmtDuration(Number(candle.low) || 0, "compact"))}</small>`;
    }
    const rect = wrap.getBoundingClientRect();
    const x = Math.min(rect.width - 190, Math.max(8, event.clientX - rect.left + 14));
    const yPos = Math.max(8, event.clientY - rect.top - 80);
    tip.style.left = `${x}px`;
    tip.style.top = `${yPos}px`;
    tip.hidden = false;
  }
  function renderCandles(candles) {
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
        low: Math.min(...blocks)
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
        categoryParts.push(`<rect class="candle-category-bar" x="${offset.toFixed(2)}" y="${categoryTop}" width="${Math.max(0.8, widthPx).toFixed(2)}" height="${categoryHeight}" fill="${esc(category.color || CATEGORY_COLORS[category.key] || "#7B858A")}"><title>${esc(category.label || CATEGORY_LABELS[category.key] || "\u5176\u4ED6")} ${Math.round(seconds / total * 100)}%</title></rect>`);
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
    chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="\u6BCF\u65E5\u4F7F\u7528 K \u7EBF">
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
      const peakCategory = CATEGORY_LABELS[peak?.top_app_category] || peak?.top_category_label || "\u5176\u4ED6";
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
        insights.innerHTML = `<div class="candle-insight"><span>${esc(copy.peakLabel)}</span><strong>${esc(fmtDay(peak.date))} \xB7 ${esc(fmtDuration(Number(peak.total) || 0, "compact"))}</strong><small>${esc(copy.mainApp)} ${esc(displayAppName(peak.top_app || "\u2014"))} \xB7 ${esc(peakCategory)}</small></div>
        <div class="candle-insight"><span>${esc(copy.focusLabel)}</span><strong>${Math.round(categorySeconds ? focusSeconds / categorySeconds * 100 : 0)}%</strong><small>${esc(copy.focusNote)}</small></div>`;
      }
    }
  }
  function showCandleTooltip(index, event) {
    const candle = state.candleSeries?.[index];
    const tip = $("#candleTooltip");
    const wrap = $(".candle-chart-wrap");
    if (!candle || !tip || !wrap) return;
    const copy = candleText();
    const blocks = (candle.blocks || []).map((value) => fmtDuration(Number(value) || 0, "compact")).join(" \xB7 ");
    const pair = state.candleMetric === "total" ? `${esc(copy.prevDay)} ${esc(fmtDuration(Number(candle.open) || 0, "compact"))} \xB7 ${esc(copy.today)} ${esc(fmtDuration(Number(candle.close) || 0, "compact"))}` : `${esc(copy.firstBlock)} ${esc(fmtDuration(Number(candle.open) || 0, "compact"))} \xB7 ${esc(copy.lastBlock)} ${esc(fmtDuration(Number(candle.close) || 0, "compact"))}`;
    tip.innerHTML = `<strong>${esc(candleDateLabel(candle.date))}</strong>
    <span>${esc(copy.total)}\uFF1A${esc(fmtDuration(Number(candle.total) || 0))}</span>
    <span>${pair}</span>
    <small>${esc(copy.blocks)}\uFF1A${esc(blocks)}</small>`;
    const rect = wrap.getBoundingClientRect();
    const x = Math.min(rect.width - 190, Math.max(8, event.clientX - rect.left + 14));
    const yPos = Math.max(8, event.clientY - rect.top - 80);
    tip.style.left = `${x}px`;
    tip.style.top = `${yPos}px`;
    tip.hidden = false;
  }
  function hideCandleTooltip() {
    const tip = $("#candleTooltip");
    if (tip) tip.hidden = true;
  }

  // src/datepicker.js
  function updateTopDate() {
    const selected2 = parseLocalDate(state.selectedDay);
    setText("topDateWeekday", state.selectedDay === state.today ? "\u4ECA\u5929" : WEEKDAYS[selected2.getDay()]);
    setText("topDateLabel", fmtDay(state.selectedDay));
    $("#topPrevDay").disabled = false;
    $("#topNextDay").disabled = state.selectedDay >= state.today;
  }
  function datePickerLocale() {
    return window.I18N?.current?.() === "en" ? "en-US" : window.I18N?.current?.() === "ja" ? "ja-JP" : "zh-CN";
  }
  function renderDatePicker() {
    const picker = $("#datePicker");
    const year = state.pickerYear;
    const month = state.pickerMonth;
    if (year == null || month == null) return;
    const locale = datePickerLocale();
    const monthDate = new Date(year, month, 1);
    $("#datePickerMonth").textContent = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long"
    }).format(monthDate);
    const weekdayLabels = [];
    for (let index = 0; index < 7; index++) {
      const sample = new Date(2024, 0, 7 + index);
      weekdayLabels.push(`<span>${esc(new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(sample))}</span>`);
    }
    $("#datePickerWeekdays").innerHTML = weekdayLabels.join("");
    const firstWeekday = monthDate.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let index = 0; index < firstWeekday; index++) {
      cells.push('<span class="date-picker-day blank" aria-hidden="true"></span>');
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = localISODate(new Date(year, month, day));
      const disabled = iso > state.today;
      const classes = ["date-picker-day"];
      if (iso === state.today) classes.push("today");
      if (iso === state.selectedDay) classes.push("selected");
      cells.push(`<button type="button" class="${classes.join(" ")}" data-date="${iso}" ${disabled ? "disabled" : ""} aria-label="${esc(fmtDayLong(iso))}">${day}</button>`);
    }
    $("#datePickerGrid").innerHTML = cells.join("");
    const currentMonth = new Date(parseLocalDate(state.today).getFullYear(), parseLocalDate(state.today).getMonth(), 1);
    $("#datePickerNextMonth").disabled = monthDate >= currentMonth;
    $("#datePickerPrevMonth").disabled = year <= 2010 && month <= 0;
    picker.hidden = false;
    $("#topDateToday").setAttribute("aria-expanded", "true");
  }
  function openDatePicker() {
    const selected2 = parseLocalDate(state.selectedDay);
    state.pickerYear = selected2.getFullYear();
    state.pickerMonth = selected2.getMonth();
    renderDatePicker();
  }
  function closeDatePicker() {
    $("#datePicker").hidden = true;
    $("#topDateToday").setAttribute("aria-expanded", "false");
  }
  function toggleDatePicker() {
    if ($("#datePicker").hidden) openDatePicker();
    else closeDatePicker();
  }
  function choosePickerDate(iso) {
    if (!iso || iso > state.today) return;
    state.selectedDay = iso;
    closeDatePicker();
    load();
  }
  function shiftDay(delta) {
    closeDatePicker();
    const next = addDays(state.selectedDay, delta);
    if (next > state.today) return;
    state.selectedDay = next;
    load();
  }
  function goToday() {
    closeDatePicker();
    state.selectedDay = state.today;
    load();
  }

  // src/insights.js
  function renderInsights(data) {
    const categories = Array.isArray(data.categories) && data.categories.length ? data.categories : APP_CATEGORIES.map((category) => ({ ...category, seconds: 0, percent: 0 }));
    const total = categories.reduce((sum, category) => sum + Number(category.seconds || 0), 0);
    const donut = $("#categoryDonut");
    let cursor = 0;
    const segments = [];
    for (const category of categories) {
      const seconds = Number(category.seconds || 0);
      if (seconds <= 0) continue;
      const start = cursor / Math.max(1, total) * 100;
      cursor += seconds;
      const end = cursor / Math.max(1, total) * 100;
      segments.push(`${category.color || CATEGORY_COLORS[category.key]} ${start.toFixed(3)}% ${end.toFixed(3)}%`);
    }
    donut.style.background = segments.length ? `conic-gradient(from -90deg, ${segments.join(", ")})` : "conic-gradient(var(--surface-soft) 0 100%)";
    setText("categoryTotal", fmtDuration(total, "compact"));
    setText(
      "categoryPeriod",
      data.period === "week" ? "\u672C\u5468" : data.focus && data.focus.is_today ? "\u4ECA\u5929" : fmtDay(data.focus?.date || state.selectedDay)
    );
    $("#categoryLegend").innerHTML = categories.map((category) => `
    <div class="category-row" style="--cat-color:${category.color || CATEGORY_COLORS[category.key]}">
      <i class="category-dot"></i>
      <b>${esc(category.label || CATEGORY_LABELS[category.key] || "\u5176\u4ED6")}</b>
      <span class="cat-time">${fmtDuration(category.seconds || 0, "compact")}</span>
      <span class="cat-percent">${Math.round(category.percent || 0)}%</span>
    </div>`).join("");
    setText("focusScore", `${Math.round(Number(data.category_focus?.ratio) || 0)}%`);
    const delta = data.summary?.delta_percent;
    setText(
      "periodCompare",
      delta === null || delta === void 0 ? "\u6682\u65E0\u4E0A\u671F\u4F7F\u7528\u6570\u636E\u53EF\u5BF9\u6BD4" : `\u603B\u4F7F\u7528\u8F83\u4E0A\u671F ${delta >= 0 ? "+" : ""}${Number(delta).toFixed(1)}%`
    );
  }
  var TREND_RANGE_KEY = "timenook.trendRange";
  var TREND_RANGES = ["15d", "1m", "3m", "6m"];
  var TREND_RANGE_LABELS = {
    "15d": "\u8FD1 15 \u5929",
    "1m": "\u8FD1 1 \u4E2A\u6708",
    "3m": "\u8FD1 3 \u4E2A\u6708",
    "6m": "\u8FD1 6 \u4E2A\u6708"
  };
  function currentTrendRange() {
    let saved = "";
    try {
      saved = localStorage.getItem(TREND_RANGE_KEY) || "";
    } catch (error) {
      saved = "";
    }
    return TREND_RANGES.includes(saved) ? saved : "6m";
  }
  function syncTrendRangeButtons(range = currentTrendRange()) {
    document.querySelectorAll("[data-trend-range]").forEach((button) => {
      const active = button.dataset.trendRange === range;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }
  function renderFocusTrend() {
    const container = $("#monthlyTrend");
    if (!container) return;
    const data = state.trendData || {};
    const buckets = Array.isArray(data.buckets) ? data.buckets : [];
    syncTrendRangeButtons(data.range || currentTrendRange());
    if (!buckets.length) {
      container.innerHTML = '<span class="trend-empty">\u6682\u65E0\u8D8B\u52BF\u6570\u636E</span>';
      return;
    }
    const maxSeconds = Math.max(1, ...buckets.map((bucket) => Number(bucket.active_seconds) || 0));
    container.classList.toggle("trend-dense", buckets.length > 20);
    container.style.gridTemplateColumns = `repeat(${buckets.length}, minmax(0, 1fr))`;
    container.innerHTML = buckets.map((bucket) => {
      const active = Number(bucket.active_seconds) || 0;
      const height = active > 0 ? Math.max(4, active / maxSeconds * 112) : 2;
      const parts = (bucket.categories || []).filter((category) => Number(category.seconds) > 0).map(
        (category) => `<i style="height:${Number(category.seconds) / Math.max(1, active) * 100}%;--cat-color:${category.color || CATEGORY_COLORS[category.key]}"></i>`
      ).join("");
      const title = `${bucket.label} \xB7 \u4F7F\u7528 ${fmtDuration(active, "compact")} \xB7 \u4E13\u6CE8 ${Math.round(Number(bucket.focus_ratio) || 0)}%`;
      return `<div class="trend-col" title="${esc(title)}">
      <span class="trend-bar-area"><span class="trend-bar" style="height:${height.toFixed(1)}px">${parts}</span></span>
      <span class="trend-label">${esc(bucket.label)}</span>
      <span class="trend-focus">${Math.round(Number(bucket.focus_ratio) || 0)}%</span>
    </div>`;
    }).join("");
    const summary = data.summary || {};
    const current = Number(summary.focus_ratio) || 0;
    const previous = Number(summary.previous_focus_ratio) || 0;
    const label = TREND_RANGE_LABELS[data.range] || "\u8FD1 6 \u4E2A\u6708";
    setText(
      "trendCompare",
      previous > 0 ? `${label}\u4E13\u6CE8\u5360\u6BD4 ${Math.round(current)}%\uFF0C\u8F83\u4E0A\u4E00\u6BB5 ${current - previous >= 0 ? "+" : ""}${(current - previous).toFixed(1)}%` : `${label}\u4E13\u6CE8\u5360\u6BD4 ${Math.round(current)}%`
    );
    $("#trendLegend").innerHTML = APP_CATEGORIES.map((category) => `
    <span><i style="--cat-color:${category.color}"></i>${category.label}</span>`).join("");
  }
  async function loadFocusTrend({ force = false } = {}) {
    const container = $("#monthlyTrend");
    if (!force && (state.trendLoaded || state.trendFailed)) return;
    state.trendLoaded = false;
    state.trendFailed = false;
    const range = currentTrendRange();
    try {
      const response = await fetch(`/api/focus-trend?range=${range}`, {
        cache: "no-store",
        headers: { "X-Timenook": API_TOKEN }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      state.trendData = await response.json();
      state.trendLoaded = true;
      renderFocusTrend();
    } catch (error) {
      console.error("focus trend failed", error);
      state.trendFailed = true;
      if (container) {
        container.innerHTML = '<button class="trend-empty trend-retry" type="button">\u8D8B\u52BF\u6570\u636E\u8BFB\u53D6\u5931\u8D25\uFF0C\u70B9\u51FB\u91CD\u8BD5</button>';
      }
    }
  }
  async function setTrendRange(range) {
    if (!TREND_RANGES.includes(range)) return;
    try {
      localStorage.setItem(TREND_RANGE_KEY, range);
    } catch (error) {
    }
    syncTrendRangeButtons(range);
    const container = $("#monthlyTrend");
    if (container) container.innerHTML = '<span class="trend-empty">\u6B63\u5728\u7EDF\u8BA1\u2026</span>';
    await loadFocusTrend({ force: true });
  }
  async function saveAppCategory(app, category) {
    try {
      const result = await postJSON("/api/app-category", { app, category });
      if (state.data) state.data.settings.app_categories = result.app_categories;
      state.trendLoaded = false;
      state.trendFailed = false;
      await load({ silent: true });
      showToast(`\u5DF2\u5C06\u300C${displayAppName(app)}\u300D\u5F52\u4E3A${CATEGORY_LABELS[category] || "\u5176\u4ED6"}`);
    } catch (error) {
      showToast("\u5206\u7C7B\u4FDD\u5B58\u5931\u8D25");
    }
  }

  // src/privacy.js
  var PRIVATE_APP_SUGGESTIONS = [
    { app: "KeePassXC", exe: "KeePassXC.exe" },
    { app: "KeePass", exe: "KeePass.exe" },
    { app: "Bitwarden", exe: "Bitwarden.exe" },
    { app: "1Password", exe: "1Password.exe" },
    { app: "LastPass", exe: "LastPass.exe" },
    { app: "Dashlane", exe: "Dashlane.exe" }
  ];
  function baseProcess(exe) {
    return String(exe || "").split(/[\\/]/).pop() || "";
  }
  function privacyRules() {
    const settings = state.data?.settings || {};
    return {
      ignored_apps: Array.isArray(settings.ignored_apps) ? settings.ignored_apps : [],
      title_keywords: Array.isArray(settings.title_keywords) ? settings.title_keywords : [],
      title_filter_mode: settings.title_filter_mode === "ignore" ? "ignore" : "mask"
    };
  }
  function updatePrivacyDatalist(catalog) {
    const datalist = $("#appSuggestions");
    if (!datalist) return;
    const seen = /* @__PURE__ */ new Set();
    const entries = [...catalog || [], ...PRIVATE_APP_SUGGESTIONS];
    datalist.innerHTML = "";
    for (const entry of entries) {
      const process = baseProcess(entry.exe) || entry.exe || entry.app;
      if (!process || seen.has(process.toLowerCase())) continue;
      seen.add(process.toLowerCase());
      const option = document.createElement("option");
      option.value = process;
      option.label = entry.app || process;
      datalist.appendChild(option);
    }
  }
  function renderPrivacyUI() {
    if (!$("#excludeChips")) return;
    const rules = privacyRules();
    const exclude = $("#excludeChips");
    exclude.innerHTML = rules.ignored_apps.length ? rules.ignored_apps.map((name, index) => `<span class="chip"><span>${esc(name)}</span><button type="button" data-privacy-list="apps" data-index="${index}" aria-label="\u79FB\u9664 ${esc(name)}">\xD7</button></span>`).join("") : '<span class="chip-empty">\u8FD8\u6CA1\u6709\u6392\u9664\u7684\u5E94\u7528</span>';
    const keywords = $("#keywordChips");
    keywords.innerHTML = rules.title_keywords.length ? rules.title_keywords.map((word, index) => `<span class="chip"><span>${esc(word)}</span><button type="button" data-privacy-list="keywords" data-index="${index}" aria-label="\u79FB\u9664 ${esc(word)}">\xD7</button></span>`).join("") : '<span class="chip-empty">\u8FD8\u6CA1\u6709\u8BBE\u7F6E\u654F\u611F\u5173\u952E\u8BCD</span>';
    const mode = $("#titleFilterMode");
    if (mode) mode.value = rules.title_filter_mode;
  }
  async function savePrivacySettings(nextRules) {
    try {
      const result = await postJSON("/api/settings", nextRules);
      if (state.data) state.data.settings = result.settings;
      renderPrivacyUI();
      showToast("\u9690\u79C1\u8BBE\u7F6E\u5DF2\u751F\u6548");
    } catch (error) {
      showToast("\u9690\u79C1\u8BBE\u7F6E\u4FDD\u5B58\u5931\u8D25");
    }
  }
  async function addPrivacyEntry(kind) {
    const rules = privacyRules();
    if (kind === "apps") {
      let value = $("#excludeInput").value.trim();
      if (!value) return;
      const catalog = [...state.data?.app_catalog || [], ...PRIVATE_APP_SUGGESTIONS];
      const match = catalog.find((entry) => {
        const proc = baseProcess(entry.exe) || entry.exe;
        return value === entry.exe || value === proc || value.toLowerCase() === String(entry.app).toLowerCase() || value.toLowerCase() === String(proc).toLowerCase();
      });
      if (match) value = baseProcess(match.exe) || match.exe;
      if (!rules.ignored_apps.some((item) => item.toLowerCase() === value.toLowerCase())) {
        rules.ignored_apps.push(value);
      }
      $("#excludeInput").value = "";
    } else {
      const value = $("#keywordInput").value.trim();
      if (!value) return;
      if (!rules.title_keywords.some((item) => item.toLowerCase() === value.toLowerCase())) {
        rules.title_keywords.push(value);
      }
      $("#keywordInput").value = "";
    }
    await savePrivacySettings(rules);
  }
  function showPrivacyWelcomeIfNeeded(settings) {
    if (!settings || settings.privacy_onboarded !== false) return;
    if (state.privacyShown) return;
    state.privacyShown = true;
    state.privacyReference = false;
    setText("privacyAccept", "\u6211\u77E5\u9053\u4E86\uFF0C\u5F00\u59CB\u4F7F\u7528");
    const modal = $("#privacyModal");
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add("modal-open");
  }
  function openPrivacyNotice() {
    state.privacyReference = true;
    setText("privacyAccept", "\u5173\u95ED");
    const modal = $("#privacyModal");
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    setTimeout(() => $("#privacyAccept").focus(), 20);
  }
  function closePrivacyNotice() {
    const modal = $("#privacyModal");
    if (modal) modal.hidden = true;
    state.privacyReference = false;
    if (!state.modalOpen) document.body.classList.remove("modal-open");
  }
  async function acceptPrivacy() {
    if (state.privacyReference) {
      closePrivacyNotice();
      return;
    }
    const modal = $("#privacyModal");
    try {
      await postJSON("/api/privacy/accept", {});
      if (state.data) state.data.settings.privacy_onboarded = true;
      modal.hidden = true;
      if (!state.modalOpen) document.body.classList.remove("modal-open");
      await load({ silent: true });
      showToast("\u9690\u79C1\u8BF4\u660E\u5DF2\u786E\u8BA4\uFF0C\u5F00\u59CB\u8BB0\u5F55");
    } catch (error) {
      showToast("\u786E\u8BA4\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5");
    }
  }

  // src/timeline.js
  var TIMELINE_ZOOM_LEVELS = [1, 1.5, 2, 3, 4];
  var TIMELINE_SCALES = {
    1: { grid: 180, labels: 180, text: "\u6BCF 3 \u5C0F\u65F6" },
    1.5: { grid: 60, labels: 60, text: "\u6BCF 1 \u5C0F\u65F6" },
    2: { grid: 30, labels: 60, text: "\u6BCF 30 \u5206\u949F" },
    3: { grid: 15, labels: 30, text: "\u6BCF 30 \u5206\u949F \xB7 \u7EC6\u683C 15 \u5206\u949F" },
    4: { grid: 15, labels: 15, text: "\u6BCF 15 \u5206\u949F" }
  };
  function renderTimeline(data) {
    const track = $("#timelineTrack");
    const container = $("#timelineSegments");
    container.innerHTML = "";
    const dayStart = data.focus.start;
    const daySeconds = 86400;
    const timeline = data.timeline || [];
    let activeSeconds = 0;
    const perApp = /* @__PURE__ */ new Map();
    let idleSeconds = 0;
    for (const item of timeline) {
      const left = Math.max(0, Math.min(100, (item.start - dayStart) / daySeconds * 100));
      const width = Math.max(0, Math.min(100 - left, item.duration / daySeconds * 100));
      if (item.kind === "active") {
        activeSeconds += item.duration;
        perApp.set(item.app, (perApp.get(item.app) || 0) + item.duration);
      } else {
        idleSeconds += item.duration;
      }
      const node = document.createElement("div");
      node.className = `segment ${item.kind === "active" ? "active" : "idle"}${width < 0.5 ? " tiny" : ""}`;
      if (item.id != null) node.dataset.segmentId = String(item.id);
      if (item.kind === "active") node.dataset.app = item.app;
      node.style.left = `${left.toFixed(3)}%`;
      node.style.width = `${Math.max(width, 0.18).toFixed(3)}%`;
      if (item.kind === "active") {
        node.style.setProperty("--seg-color", colorFor(item.app));
        if (width > 5.5) node.textContent = displayAppName(item.app);
      }
      const label = item.kind === "active" ? displayAppName(item.app) : "\u79BB\u5F00";
      node.dataset.tipTitle = label;
      node.dataset.tipMeta = `${fmtRange(item.start, item.end)} \xB7 ${fmtDuration(item.duration)}`;
      node.dataset.tipDetail = item.kind === "active" ? item.title || "" : item.title || "\u6CA1\u6709\u952E\u9F20\u6D3B\u52A8";
      node.dataset.tipColor = item.kind === "active" ? colorFor(item.app) : "#c8c1b1";
      container.appendChild(node);
    }
    const activeApps = [...perApp.entries()].sort((a, b) => b[1] - a[1]);
    const hasActive = activeSeconds > 1;
    renderPhases(timeline, dayStart);
    renderHighlight(timeline, daySeconds);
    $("#timelineEmpty").hidden = hasActive;
    if (!hasActive && timeline.length === 0) {
      $("#timelineEmpty").querySelector("p").textContent = "\u8FD9\u4E00\u5929\u8FD8\u6CA1\u6709\u4F7F\u7528\u8BB0\u5F55";
    } else if (!hasActive) {
      $("#timelineEmpty").querySelector("p").textContent = "\u53EA\u6709\u79BB\u5F00\u8BB0\u5F55\uFF0C\u6CA1\u6709\u5E94\u7528\u4F7F\u7528";
    }
    const summaryParts = [];
    if (hasActive) summaryParts.push(`\u4F7F\u7528 ${fmtDuration(activeSeconds)}`);
    summaryParts.push(`\u5171 ${activeApps.length} \u4E2A\u5E94\u7528`);
    if (idleSeconds > 60) summaryParts.push(`\u79BB\u5F00 ${fmtDuration(idleSeconds)}`);
    setText("timelineSummary", summaryParts.join(" \xB7 "));
    const legend = $("#timelineLegend");
    legend.innerHTML = "";
    for (const [name, seconds] of activeApps.slice(0, 5)) {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.style.setProperty("--legend-color", colorFor(name));
      item.innerHTML = `<i></i><b>${esc(name)}</b>${fmtDuration(seconds, "compact")}`;
      legend.appendChild(item);
    }
    if (activeApps.length > 5) {
      const more = document.createElement("span");
      more.className = "legend-more";
      more.textContent = `+${activeApps.length - 5}`;
      legend.appendChild(more);
    }
    if (!hasActive) {
      const none = document.createElement("span");
      none.className = "legend-item";
      none.style.setProperty("--legend-color", "#ded8ca");
      none.innerHTML = "<i></i>\u6682\u65E0\u5E94\u7528\u8BB0\u5F55";
      legend.appendChild(none);
    }
    const marker = $("#nowMarker");
    const now = data.now || Date.now() / 1e3;
    if (data.focus.is_today && now >= dayStart && now < dayStart + daySeconds) {
      marker.hidden = false;
      marker.style.left = `${Math.max(0, Math.min(100, (now - dayStart) / daySeconds * 100)).toFixed(3)}%`;
    } else {
      marker.hidden = true;
    }
    renderTimelineScale();
    scheduleTimelineHScroll();
    applyTimelineAppHighlight(state.hoveredRankApp);
    applyTimelineDetailHighlight(state.hoveredRecentId);
    track.setAttribute("aria-label", `\u5171 ${fmtDuration(activeSeconds)} \u4F7F\u7528\u8BB0\u5F55`);
  }
  function renderPhases(timeline, dayStart) {
    const phases = [
      { name: "\u51CC\u6668", range: "00\u201306", start: 0, end: 6 },
      { name: "\u4E0A\u5348", range: "06\u201312", start: 6, end: 12 },
      { name: "\u4E0B\u5348", range: "12\u201318", start: 12, end: 18 },
      { name: "\u665A\u4E0A", range: "18\u201324", start: 18, end: 24 }
    ];
    const stats = phases.map((phase) => {
      const start = dayStart + phase.start * 3600;
      const end = dayStart + phase.end * 3600;
      let seconds = 0;
      const apps = /* @__PURE__ */ new Map();
      for (const item of timeline) {
        if (item.kind !== "active") continue;
        const overlap = Math.max(0, Math.min(item.end, end) - Math.max(item.start, start));
        if (overlap <= 0) continue;
        seconds += overlap;
        apps.set(item.app, (apps.get(item.app) || 0) + overlap);
      }
      const top = [...apps.entries()].sort((a, b) => b[1] - a[1])[0];
      return { ...phase, seconds, topApp: top ? top[0] : "", ratio: Math.min(100, seconds / (6 * 3600) * 100) };
    });
    const strip = $("#phaseStrip");
    strip.innerHTML = stats.map((phase) => {
      const color = phase.topApp ? colorFor(phase.topApp) : "#d8d1c0";
      return `<div class="phase-item" data-tip data-tip-title="${esc(phase.name)} \xB7 ${phase.range} \u70B9"
      data-tip-meta="\u4F7F\u7528 ${esc(fmtDuration(phase.seconds))} \xB7 \u5360\u8BE5\u65F6\u6BB5 ${Math.round(phase.ratio)}%"
      data-tip-detail="${phase.topApp ? `\u6700\u5E38\u7528\uFF1A${esc(displayAppName(phase.topApp))}` : "\u8FD9\u4E2A\u65F6\u6BB5\u6CA1\u6709\u4F7F\u7528\u8BB0\u5F55"}"
      data-tip-color="${color}">
      <div class="phase-head"><span class="phase-name">${phase.name}<small>${phase.range}</small></span><span class="phase-value">${fmtDuration(phase.seconds, "compact")}</span></div>
      <div class="phase-meter"><i style="width:${Math.max(phase.seconds > 0 ? 2 : 0, phase.ratio).toFixed(1)}%;--phase-color:${color}"></i></div>
      <div class="phase-app" style="--phase-color:${color}"><i></i>${phase.topApp ? esc(displayAppName(phase.topApp)) : "\u6CA1\u6709\u8BB0\u5F55"}</div>
    </div>`;
    }).join("");
  }
  function renderHighlight(timeline, daySeconds) {
    const node = $("#timelineHighlight");
    const totals = /* @__PURE__ */ new Map();
    for (const item of timeline) {
      if (item.kind !== "active") continue;
      const app = item.app || "\u672A\u77E5\u5E94\u7528";
      totals.set(app, (totals.get(app) || 0) + item.duration);
    }
    const top = [...totals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (!top || top[1] < 600) {
      node.hidden = true;
      node.innerHTML = "";
      return;
    }
    const share = daySeconds > 0 ? Math.min(100, Math.round(top[1] / daySeconds * 100)) : 0;
    node.hidden = false;
    node.innerHTML = `<span class="highlight-icon"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M10.2 1.8 4.3 10h4l-1 6.2L13.9 8h-4l.3-6.2Z"/></svg></span>
    <strong>\u5F53\u5929\u4F7F\u7528\u6700\u591A ${fmtDuration(top[1])}</strong>
    <span class="highlight-meta" title="${esc(appNameTitle(top[0]))}">${esc(displayAppName(top[0]))} \xB7 \u5360\u5168\u5929 ${share}%</span>`;
  }
  function timelineZoomRatio() {
    const viewport = $("#timelineViewport");
    if (!viewport) return 0.5;
    const width = Math.max(1, viewport.scrollWidth);
    return (viewport.scrollLeft + viewport.clientWidth / 2) / width;
  }
  function renderTimelineScale() {
    const config = TIMELINE_SCALES[state.timelineZoom] || TIMELINE_SCALES[1];
    const scale = $("#hourScale");
    if (scale) {
      scale.innerHTML = "";
      for (let minutes = 0; minutes <= 1440; minutes += config.labels) {
        const span = document.createElement("span");
        span.textContent = `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
        scale.appendChild(span);
      }
    }
    const grid = $("#timelineTrack .track-grid");
    if (grid) grid.style.backgroundSize = `${(config.grid / 1440 * 100).toFixed(4)}% 100%`;
    setText("timelineZoomGranularity", config.text);
  }
  function applyTimelineAppHighlight(app) {
    const container = $("#timelineSegments");
    if (!container) return;
    const target = String(app || "");
    let matches = 0;
    for (const node of container.querySelectorAll(".segment")) {
      const match = Boolean(target) && node.dataset.app === target;
      node.classList.toggle("app-match", match);
      if (match) matches += 1;
    }
    container.classList.toggle("app-focus", Boolean(target) && matches > 0);
  }
  function applyTimelineDetailHighlight(segmentId) {
    const container = $("#timelineSegments");
    if (!container) return;
    const target = segmentId == null ? "" : String(segmentId);
    let matches = 0;
    for (const node of container.querySelectorAll(".segment")) {
      const match = Boolean(target) && node.dataset.segmentId === target;
      node.classList.toggle("detail-match", match);
      if (match) matches += 1;
    }
    container.classList.toggle("detail-focus", Boolean(target) && matches > 0);
  }
  function applyWeekDetailHighlight(app, date) {
    const chart = $("#weekChart");
    if (!chart) return;
    const targetApp = String(app || "");
    const targetDate = String(date || "");
    const parts = [...chart.querySelectorAll(".bar-part[data-app]")];
    const match = parts.find(
      (part) => part.dataset.app === targetApp && part.dataset.date === targetDate
    );
    chart.classList.toggle("has-detail-focus", Boolean(match));
    chart.querySelectorAll(".week-col").forEach((col) => {
      col.classList.toggle("has-detail-focus", Boolean(match) && col.dataset.date === targetDate);
    });
    parts.forEach((part) => {
      part.classList.toggle("week-part-match", part === match);
    });
  }
  function updateTimelineHScroll() {
    const viewport = $("#timelineViewport");
    const bar = $("#timelineHScroll");
    const thumb = $("#timelineHScrollThumb");
    if (!viewport || !bar || !thumb) return;
    const maxScroll = viewport.scrollWidth - viewport.clientWidth;
    if (maxScroll <= 1 || state.timelineZoom <= 1) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const width = Math.max(5, viewport.clientWidth / viewport.scrollWidth * 100);
    const left = Math.min(100 - width, viewport.scrollLeft / viewport.scrollWidth * 100);
    thumb.style.width = `${width.toFixed(3)}%`;
    thumb.style.left = `${Math.max(0, left).toFixed(3)}%`;
  }
  var timelineHScrollFrame = 0;
  function scheduleTimelineHScroll() {
    if (timelineHScrollFrame) return;
    timelineHScrollFrame = requestAnimationFrame(() => {
      timelineHScrollFrame = 0;
      updateTimelineHScroll();
    });
  }
  function updateTimelineZoomControls() {
    const index = TIMELINE_ZOOM_LEVELS.indexOf(state.timelineZoom);
    const level = TIMELINE_ZOOM_LEVELS.includes(state.timelineZoom) ? index : 0;
    setText("timelineZoomReset", `${Math.round(state.timelineZoom * 100)}%`);
    const out = $("#timelineZoomOut");
    const inBtn = $("#timelineZoomIn");
    if (out) out.disabled = level <= 0;
    if (inBtn) inBtn.disabled = level >= TIMELINE_ZOOM_LEVELS.length - 1;
  }
  function applyTimelineZoom(zoom, anchorRatio = null, persist = true) {
    const viewport = $("#timelineViewport");
    const canvas = $("#timelineCanvas");
    if (!viewport || !canvas) return;
    const currentRatio = anchorRatio === null ? timelineZoomRatio() : anchorRatio;
    const target = TIMELINE_ZOOM_LEVELS.includes(Number(zoom)) ? Number(zoom) : 1;
    state.timelineZoom = target;
    canvas.style.width = `${target * 100}%`;
    updateTimelineZoomControls();
    renderTimelineScale();
    if (persist) {
      try {
        localStorage.setItem("timetrace.timelineZoom", String(target));
      } catch (error) {
      }
    }
    requestAnimationFrame(() => {
      const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      if (target <= 1) {
        viewport.scrollLeft = 0;
      } else {
        const center = currentRatio * viewport.scrollWidth - viewport.clientWidth / 2;
        viewport.scrollLeft = Math.max(0, Math.min(maxScroll, center));
      }
      updateTimelineHScroll();
    });
  }
  function stepTimelineZoom(direction, anchorRatio = null) {
    const current = TIMELINE_ZOOM_LEVELS.indexOf(state.timelineZoom);
    const base = current >= 0 ? current : 0;
    const next = Math.max(0, Math.min(TIMELINE_ZOOM_LEVELS.length - 1, base + direction));
    if (next === base) return;
    applyTimelineZoom(TIMELINE_ZOOM_LEVELS[next], anchorRatio);
  }
  function resetTimelineZoom() {
    applyTimelineZoom(1, 0.5);
  }

  // src/recent.js
  function renderRecent(data) {
    const list = $("#recentList");
    const recent = (data.recent || []).slice(0, 12);
    list.innerHTML = recent.map((item) => {
      const idle = item.kind !== "active";
      const app = idle ? "\u79BB\u5F00" : item.app;
      const title = idle ? item.title || "\u79BB\u5F00\u7535\u8111" : item.title || "";
      return `<div class="recent-item"${item.id != null ? ` data-segment-id="${item.id}"` : ""}
      data-app="${esc(item.kind === "active" ? item.app : "")}"
      data-date="${localISODate(new Date(item.start * 1e3))}">
      <span class="recent-time">${fmtRange(item.start, item.end)}</span>
      <span class="recent-dot${idle ? " idle" : ""}" style="--app-color:${idle ? "#c8c1b1" : colorFor(app)}"></span>
      <div class="recent-main"><div class="recent-app">${esc(app === "\u79BB\u5F00" ? app : displayAppName(app))}</div><div class="recent-title">${esc(title)}</div></div>
      <span class="recent-duration">${fmtDuration(item.duration, "compact")}</span>
    </div>`;
    }).join("");
    const empty = $("#recentEmpty");
    empty.hidden = recent.length > 0;
    list.hidden = recent.length === 0;
    const label = $(".detail-card .soft-label");
    if (label) label.textContent = data.focus.is_today ? "\u6700\u8FD1\u8BB0\u5F55" : fmtDay(data.focus.date);
    applyTimelineDetailHighlight(state.hoveredRecentId);
  }

  // src/tour.js
  var TOUR_STEPS = [
    {
      title: { zh: "\u6B22\u8FCE\u6765\u5230\u65F6\u9685", en: "Welcome to Nookhour", ja: "Nookhour \u3078\u3088\u3046\u3053\u305D" },
      body: {
        zh: "\u65F6\u9685\u5728\u672C\u673A\u8BB0\u5F55\u5E94\u7528\u4F7F\u7528\u65F6\u957F\u3002\u8FD9\u4E2A\u7CBE\u7B80\u5BFC\u822A\u4F1A\u7528 8 \u6B65\u4ECB\u7ECD\u4E3B\u8981\u9875\u9762\u3001\u8BBE\u7F6E\u548C\u6570\u636E\u5B89\u5168\uFF1B\u4E4B\u540E\u53EF\u968F\u65F6\u4ECE\u8BBE\u7F6E\u91CD\u65B0\u6253\u5F00\u3002",
        en: "Nookhour records app usage locally. This short eight-step tour covers the main pages, settings, and data safety; replay it anytime from Settings.",
        ja: "Nookhour \u306F\u30A2\u30D7\u30EA\u306E\u4F7F\u7528\u6642\u9593\u3092\u30ED\u30FC\u30AB\u30EB\u306B\u8A18\u9332\u3057\u307E\u3059\u3002\u3053\u306E8\u30B9\u30C6\u30C3\u30D7\u3067\u4E3B\u8981\u753B\u9762\u30FB\u8A2D\u5B9A\u30FB\u30C7\u30FC\u30BF\u4FDD\u8B77\u3092\u7D39\u4ECB\u3057\u307E\u3059\u3002\u8A2D\u5B9A\u304B\u3089\u3044\u3064\u3067\u3082\u518D\u8868\u793A\u3067\u304D\u307E\u3059\u3002"
      }
    },
    {
      target: "#overview",
      title: { zh: "\u603B\u89C8\u4E0E\u65F6\u95F4\u7EBF", en: "Overview and timeline", ja: "\u6982\u8981\u3068\u30BF\u30A4\u30E0\u30E9\u30A4\u30F3" },
      body: {
        zh: "\u603B\u89C8\u663E\u793A\u4ECA\u65E5\u603B\u65F6\u957F\u3001\u6D3B\u8DC3\u5360\u6BD4\u3001\u5E94\u7528\u5207\u6362\u548C\u6700\u5E38\u7528\u5E94\u7528\u3002\u4E0B\u9762\u7684\u65F6\u95F4\u7EBF\u53EF\u4EE5\u67E5\u770B\u6BCF\u4E00\u6BB5\u8BB0\u5F55\uFF0C\u70B9\u51FB\u65F6\u95F4\u5757\u53EF\u62C6\u5206\u3001\u5408\u5E76\u3001\u5220\u9664\u3001\u6539\u6210\u79BB\u5F00\u6216\u8865\u5F55\u79BB\u7EBF\u65F6\u95F4\uFF1B\u8FD9\u91CC\u4E5F\u80FD\u641C\u7D22\u548C\u7B5B\u9009\u5E94\u7528\u3002",
        en: "Overview shows today's total usage, active ratio, switches, and top apps. Below it, the timeline shows each interval; click a block to split, merge, delete, mark it away, or add offline time. Search and filters are here too.",
        ja: "\u6982\u8981\u3067\u306F\u4ECA\u65E5\u306E\u5408\u8A08\u6642\u9593\u3001\u30A2\u30AF\u30C6\u30A3\u30D6\u7387\u3001\u5207\u308A\u66FF\u3048\u56DE\u6570\u3001\u3088\u304F\u4F7F\u3046\u30A2\u30D7\u30EA\u3092\u8868\u793A\u3057\u307E\u3059\u3002\u4E0B\u306E\u30BF\u30A4\u30E0\u30E9\u30A4\u30F3\u3067\u306F\u5404\u533A\u9593\u3092\u78BA\u8A8D\u3057\u3001\u30AF\u30EA\u30C3\u30AF\u3067\u5206\u5272\u30FB\u7D50\u5408\u30FB\u524A\u9664\u30FB\u96E2\u5E2D\u30FB\u30AA\u30D5\u30E9\u30A4\u30F3\u8FFD\u52A0\u304C\u3067\u304D\u307E\u3059\u3002\u691C\u7D22\u3068\u7D5E\u308A\u8FBC\u307F\u3082\u3053\u3053\u3067\u3059\u3002"
      }
    },
    {
      target: "#ranking",
      title: { zh: "\u5E94\u7528\u6392\u884C\u4E0E\u7B5B\u9009", en: "App ranking and filters", ja: "\u30A2\u30D7\u30EA\u30E9\u30F3\u30AD\u30F3\u30B0\u3068\u7D5E\u308A\u8FBC\u307F" },
      body: {
        zh: "\u5E94\u7528\u6392\u884C\u5C55\u793A\u6BCF\u6BB5\u65F6\u957F\u7684\u5360\u6BD4\u3002\u53EF\u4EE5\u6309\u5E94\u7528\u540D\u6216\u539F\u59CB\u8FDB\u7A0B\u540D\u641C\u7D22\u3001\u6309\u5206\u7C7B\u7B5B\u9009\uFF0C\u8FD8\u80FD\u7ED9\u5E94\u7528\u6539\u540D\u3001\u8BBE\u7F6E\u5206\u7C7B\u3001\u989C\u8272\u3001\u56FE\u6807\uFF0C\u6216\u5220\u9664\u5355\u4E2A\u5E94\u7528\u7684\u6570\u636E\u3002",
        en: "The ranking shows each app's share of time. Search by display or raw process name, filter by category, rename apps, set category, color, icon, or delete one app's data.",
        ja: "\u30E9\u30F3\u30AD\u30F3\u30B0\u306F\u30A2\u30D7\u30EA\u3054\u3068\u306E\u6642\u9593\u5272\u5408\u3092\u8868\u793A\u3057\u307E\u3059\u3002\u8868\u793A\u540D\u3084\u5143\u306E\u30D7\u30ED\u30BB\u30B9\u540D\u3067\u691C\u7D22\u3057\u3001\u30AB\u30C6\u30B4\u30EA\u3067\u7D5E\u308A\u8FBC\u307F\u3001\u540D\u524D\u30FB\u30AB\u30C6\u30B4\u30EA\u30FB\u8272\u30FB\u30A2\u30A4\u30B3\u30F3\u306E\u5909\u66F4\u3084\u30A2\u30D7\u30EA\u5358\u4F4D\u306E\u30C7\u30FC\u30BF\u524A\u9664\u304C\u3067\u304D\u307E\u3059\u3002"
      }
    },
    {
      target: "#recentList",
      title: { zh: "\u5B9E\u65F6\u72B6\u6001\u4E0E\u6700\u8FD1\u660E\u7EC6", en: "Live status and recent details", ja: "\u30EA\u30A2\u30EB\u30BF\u30A4\u30E0\u72B6\u614B\u3068\u6700\u8FD1\u306E\u660E\u7D30" },
      body: {
        zh: "\u9876\u90E8\u7684\u5B9E\u65F6\u72B6\u6001\u663E\u793A\u5F53\u524D\u662F\u5426\u5728\u8BB0\u5F55\uFF0C\u70B9\u5F00\u53EF\u4EE5\u6682\u505C\u6216\u67E5\u770B\u8FFD\u8E2A\u8BCA\u65AD\u3002\u6700\u8FD1\u660E\u7EC6\u6309\u65F6\u95F4\u5217\u51FA\u521A\u624D\u7684\u5E94\u7528\u5207\u6362\uFF0C\u65B9\u4FBF\u5FEB\u901F\u6838\u5BF9\u8BB0\u5F55\u3002",
        en: "The live chip shows whether recording is active; open it to pause or view diagnostics. Recent details list recent app switches for a quick check.",
        ja: "\u4E0A\u90E8\u306E\u30E9\u30A4\u30D6\u72B6\u614B\u306F\u8A18\u9332\u4E2D\u304B\u3069\u3046\u304B\u3092\u793A\u3057\u3001\u958B\u304F\u3068\u4E00\u6642\u505C\u6B62\u3084\u8A3A\u65AD\u3092\u9078\u3079\u307E\u3059\u3002\u6700\u8FD1\u306E\u660E\u7D30\u3067\u306F\u76F4\u8FD1\u306E\u30A2\u30D7\u30EA\u5207\u308A\u66FF\u3048\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002"
      }
    },
    {
      target: "#insights",
      title: { zh: "\u8D8B\u52BF\u4E0E\u590D\u76D8", en: "Trends and review", ja: "\u50BE\u5411\u3068\u632F\u308A\u8FD4\u308A" },
      body: {
        zh: "\u5206\u7C7B\u6D1E\u5BDF\u67E5\u770B\u65F6\u95F4\u6784\u6210\uFF1B\u4E00\u5468\u8282\u594F\u89C2\u5BDF\u6BCF\u5929\u6CE2\u52A8\uFF1B\u65F6\u95F4\u65E5\u5386\u56DE\u770B\u957F\u671F\u5F3A\u5EA6\uFF1B\u590D\u76D8\u6C47\u603B\u9636\u6BB5\u6307\u6807\u3001\u5907\u6CE8\u548C\u53EF\u5BFC\u51FA\u7684 AI \u6570\u636E\u3002",
        en: "Insights breaks down time by category, Weekly rhythm shows day-to-day patterns, Calendar shows long-term intensity, and Review summarizes metrics, notes, and exportable AI data.",
        ja: "\u30AB\u30C6\u30B4\u30EA\u5206\u6790\u3067\u6642\u9593\u69CB\u6210\u3001\u9031\u306E\u30EA\u30BA\u30E0\u3067\u65E5\u3054\u3068\u306E\u5909\u5316\u3001\u30AB\u30EC\u30F3\u30C0\u30FC\u3067\u9577\u671F\u7684\u306A\u4F7F\u7528\u91CF\u3001\u632F\u308A\u8FD4\u308A\u3067\u6307\u6A19\u30FB\u30E1\u30E2\u30FBAI \u7528\u30C7\u30FC\u30BF\u3092\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002"
      }
    },
    {
      target: "#lowMemoryToggle",
      tab: "general",
      title: { zh: "\u6309\u4F60\u7684\u4E60\u60EF\u8BBE\u7F6E", en: "Make it yours", ja: "\u81EA\u5206\u597D\u307F\u306B\u8A2D\u5B9A" },
      body: {
        zh: "\u8BBE\u7F6E\u91CC\u53EF\u4EE5\u8C03\u6574\u8BED\u8A00\u3001\u79BB\u5F00\u5224\u5B9A\u3001\u8BB0\u5F55\u9891\u7387\u3001\u5F00\u673A\u81EA\u542F\u3001\u5173\u95ED\u884C\u4E3A\u548C\u4F4E\u5185\u5B58\u6A21\u5F0F\uFF1B\u9690\u79C1\u6807\u7B7E\u53EF\u6392\u9664\u5E94\u7528\u3001\u9690\u85CF\u654F\u611F\u6807\u9898\uFF1B\u76EE\u6807\u4E0E\u63D0\u9192\u3001\u5FEB\u6377\u952E\u548C\u8FFD\u8E2A\u8BCA\u65AD\u4E5F\u90FD\u5728\u8FD9\u91CC\u3002",
        en: "Settings covers language, idle detection, sampling, autostart, close behavior, and low-memory mode. Privacy excludes apps and hides sensitive titles; goals, shortcuts, and diagnostics live here too.",
        ja: "\u8A2D\u5B9A\u3067\u306F\u8A00\u8A9E\u3001\u96E2\u5E2D\u5224\u5B9A\u3001\u8A18\u9332\u983B\u5EA6\u3001\u81EA\u52D5\u8D77\u52D5\u3001\u7D42\u4E86\u6642\u306E\u52D5\u4F5C\u3001\u4F4E\u30E1\u30E2\u30EA\u30E2\u30FC\u30C9\u3092\u5909\u66F4\u3067\u304D\u307E\u3059\u3002\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC\u3067\u30A2\u30D7\u30EA\u9664\u5916\u3084\u6A5F\u5BC6\u30BF\u30A4\u30C8\u30EB\u975E\u8868\u793A\u3001\u76EE\u6A19\u30FB\u30B7\u30E7\u30FC\u30C8\u30AB\u30C3\u30C8\u30FB\u8A3A\u65AD\u3082\u8A2D\u5B9A\u3067\u304D\u307E\u3059\u3002"
      }
    },
    {
      target: "#backupJsonBtn",
      tab: "data",
      title: { zh: "\u6570\u636E\u4E0E\u9690\u79C1", en: "Data and privacy", ja: "\u30C7\u30FC\u30BF\u3068\u30D7\u30E9\u30A4\u30D0\u30B7\u30FC" },
      body: {
        zh: "\u6570\u636E\u9875\u652F\u6301\u5B8C\u6574\u5907\u4EFD\u3001SQLite \u4E0B\u8F7D\u3001\u5408\u5E76\u5907\u4EFD\u3001\u6062\u590D\u548C\u68C0\u67E5\u4FEE\u590D\u3002\u6240\u6709\u8BB0\u5F55\u53EA\u4FDD\u5B58\u5728\u672C\u673A\uFF1B\u5173\u95ED\u7A97\u53E3\u540E\u4F1A\u7EE7\u7EED\u4ECE\u6258\u76D8\u8BB0\u5F55\u3002",
        en: "The Data tab supports full backups, SQLite download, merging, restore, and repair. Everything stays on this device; closing the window keeps recording from the tray.",
        ja: "\u30C7\u30FC\u30BF\u30BF\u30D6\u3067\u306F\u5B8C\u5168\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7\u3001SQLite \u30C0\u30A6\u30F3\u30ED\u30FC\u30C9\u3001\u7D71\u5408\u3001\u5FA9\u5143\u3001\u78BA\u8A8D\u3068\u4FEE\u5FA9\u304C\u3067\u304D\u307E\u3059\u3002\u8A18\u9332\u306F\u3059\u3079\u3066\u3053\u306E PC \u306B\u4FDD\u5B58\u3055\u308C\u3001\u30A6\u30A3\u30F3\u30C9\u30A6\u3092\u9589\u3058\u3066\u3082\u30C8\u30EC\u30A4\u3067\u7D99\u7D9A\u3057\u307E\u3059\u3002"
      }
    },
    {
      title: { zh: "\u53EF\u4EE5\u5F00\u59CB\u4E86", en: "You're ready", ja: "\u6E96\u5099\u5B8C\u4E86" },
      body: {
        zh: "\u5BFC\u822A\u7ED3\u675F\u3002\u6570\u636E\u53EA\u5728\u672C\u673A\uFF0C\u5173\u95ED\u7A97\u53E3\u540E\u4ECD\u4F1A\u7EE7\u7EED\u8BB0\u5F55\u3002\u9700\u8981\u518D\u770B\u65F6\uFF0C\u6253\u5F00\u8BBE\u7F6E \u2192 \u5E38\u89C4 \u2192 \u65B0\u624B\u5BFC\u822A\u3002",
        en: "That's it. Data stays local and recording continues after closing the window. To revisit, open Settings \u2192 General \u2192 Feature tour.",
        ja: "\u4EE5\u4E0A\u3067\u3059\u3002\u30C7\u30FC\u30BF\u306F\u30ED\u30FC\u30AB\u30EB\u306B\u4FDD\u5B58\u3055\u308C\u3001\u30A6\u30A3\u30F3\u30C9\u30A6\u3092\u9589\u3058\u3066\u3082\u8A18\u9332\u306F\u7D9A\u304D\u307E\u3059\u3002\u8A2D\u5B9A \u2192 \u4E00\u822C \u2192 \u6A5F\u80FD\u30C4\u30A2\u30FC\u304B\u3089\u518D\u8868\u793A\u3067\u304D\u307E\u3059\u3002"
      }
    }
  ];
  function tourLanguage() {
    return window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
  }
  function tourText(value) {
    return value?.[tourLanguage()] || value?.zh || "";
  }
  function maybeStartTour() {
    if (state.tourActive || !state.data?.settings) return;
    if (state.data.settings.privacy_onboarded === false) return;
    try {
      if (localStorage.getItem("timenook.tour_v1_done") === "1") return;
    } catch (error) {
    }
    setTimeout(() => startTour(), 900);
  }
  function positionTour() {
    if (!state.tourActive) return;
    const step = state.tourSteps[state.tourIndex];
    const target = step?.target ? $(step.target) : null;
    const spotlight = $("#tourSpotlight");
    const card = $("#tourCard");
    const centered = !target || Boolean(step?.tab);
    $("#tourOverlay").classList.toggle("tour-centered", centered);
    if (centered) {
      if (spotlight) spotlight.hidden = true;
      if (card) {
        card.style.left = "50%";
        card.style.top = "50%";
        card.style.transform = "translate(-50%, -50%)";
      }
      return;
    }
    const rect = target.getBoundingClientRect();
    spotlight.hidden = false;
    spotlight.style.left = `${Math.max(4, rect.left - 6)}px`;
    spotlight.style.top = `${Math.max(4, rect.top - 6)}px`;
    spotlight.style.width = `${Math.max(20, rect.width + 12)}px`;
    spotlight.style.height = `${Math.max(20, rect.height + 12)}px`;
    card.style.transform = "none";
    const cardRect = card.getBoundingClientRect();
    const cardWidth = cardRect.width || 370;
    const cardHeight = cardRect.height || 220;
    let left = Math.min(Math.max(16, rect.left), window.innerWidth - cardWidth - 16);
    let top = rect.bottom + 16;
    if (top + cardHeight > window.innerHeight - 16) top = rect.top - cardHeight - 16;
    top = Math.max(16, Math.min(top, window.innerHeight - cardHeight - 16));
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }
  function renderTourStep() {
    const step = state.tourSteps[state.tourIndex];
    if (!step) {
      finishTour(true);
      return;
    }
    const prepare = () => {
      if (step.tab) {
        if ($("#settingsModal").hidden) openSettings();
        activateSettingsTab(step.tab);
      } else if (!$("#settingsModal").hidden) {
        closeSettings({ force: true });
      }
      const target = step.target ? $(step.target) : null;
      if (step.tab) {
        document.documentElement.scrollLeft = 0;
        document.body.scrollLeft = 0;
        const panel = document.querySelector(".settings-modal .modal-body");
        if (panel) panel.scrollLeft = 0;
      } else if (target) {
        target.scrollIntoView({ block: "center", inline: "nearest" });
      }
      requestAnimationFrame(() => {
        positionTour();
        setTimeout(positionTour, 120);
      });
    };
    $("#tourTitle").textContent = tourText(step.title);
    $("#tourBody").textContent = tourText(step.body);
    $("#tourProgress").textContent = `${state.tourIndex + 1} / ${state.tourSteps.length}`;
    $("#tourPrev").disabled = state.tourIndex === 0;
    $("#tourNext").textContent = state.tourIndex === state.tourSteps.length - 1 ? window.I18N?.translate?.("\u5B8C\u6210") || "\u5B8C\u6210" : window.I18N?.translate?.("\u4E0B\u4E00\u6B65") || "\u4E0B\u4E00\u6B65";
    $("#tourOverlay").hidden = false;
    state.tourActive = true;
    document.body.classList.add("tour-open");
    requestAnimationFrame(() => $("#tourCard").focus());
    prepare();
  }
  function startTour() {
    state.tourSteps = TOUR_STEPS;
    state.tourIndex = 0;
    state.tourActive = true;
    renderTourStep();
  }
  function finishTour(completed = false) {
    state.tourActive = false;
    $("#tourOverlay").hidden = true;
    $("#tourSpotlight").hidden = true;
    document.body.classList.remove("tour-open");
    try {
      localStorage.setItem("timenook.tour_v1_done", "1");
    } catch (error) {
    }
    if (!$("#settingsModal").hidden) closeSettings({ force: true });
  }
  function showTourStep(delta) {
    const next = state.tourIndex + delta;
    if (next < 0) return;
    if (next >= state.tourSteps.length) {
      finishTour(true);
      return;
    }
    state.tourIndex = next;
    renderTourStep();
  }

  // src/weekly.js
  function renderWeek(data) {
    const view = state.weekView === "lines" ? "lines" : "bars";
    const weekKey = data.range?.start_day || "";
    if (state.weekLineWeek !== weekKey) {
      state.weekLineWeek = weekKey;
      state.weekLineHidden = /* @__PURE__ */ new Set();
      state.weekLineInitialized = false;
    }
    $$("[data-week-view]").forEach((button) => {
      button.classList.toggle("active", button.dataset.weekView === view);
    });
    $("#weekBarsView").hidden = view !== "bars";
    $("#weekLinesView").hidden = view !== "lines";
    $("#weekly").classList.toggle("lines", view === "lines");
    if (view === "lines") renderWeekLines(data);
    else renderWeekBars(data);
    setText("weekTotal", fmtDuration(data.week_active_seconds || 0, "compact"));
  }
  function renderWeekBars(data) {
    const chart = $("#weekChart");
    const days = data.daily || [];
    const values = days.map((d) => d.active_seconds || 0);
    const rawMax = Math.max(...values, 0);
    const maxHours = Math.max(1, Math.ceil(rawMax / 3600));
    const axisMax = maxHours * 3600;
    const heightPx = 145;
    const axis = $("#weekAxis");
    axis.innerHTML = "";
    for (let i = 4; i >= 0; i--) {
      const span = document.createElement("span");
      const seconds = axisMax * i / 4;
      const h = seconds / 3600;
      span.textContent = h >= 1 ? `${Number(h.toFixed(h % 1 ? 1 : 0))}h` : `${Math.round(seconds / 60)}m`;
      axis.appendChild(span);
    }
    chart.innerHTML = "";
    for (const day of days) {
      const active = day.active_seconds || 0;
      const barHeight = active > 0 ? Math.max(3, active / axisMax * heightPx) : 2;
      const parts = [];
      let accounted = 0;
      const dayApps = Array.isArray(day.apps) ? day.apps : [];
      if (dayApps.length) {
        for (const app of dayApps) {
          const sec = Math.max(0, app.seconds || 0);
          accounted += sec;
          if (sec > 0) {
            parts.push(`<i class="bar-part" data-app="${esc(app.name)}" data-date="${day.date}"
            title="\u67E5\u770B ${esc(displayAppName(app.name))} \u5728 ${esc(fmtDay(day.date))} \u7684\u4F7F\u7528\u65F6\u6BB5"
            style="height:${sec / Math.max(1, active) * 100}%;--bar-color:${colorFor(app.name)}"></i>`);
          }
        }
      }
      const col = document.createElement("button");
      col.type = "button";
      col.className = `week-col${day.date === state.selectedDay ? " selected" : ""}${day.is_today ? " today" : ""}`;
      col.dataset.date = day.date;
      col.setAttribute("aria-label", `${fmtDayLong(day.date)}\uFF0C\u4F7F\u7528 ${fmtDuration(active)}`);
      col.dataset.tipTitle = fmtDayLong(day.date);
      col.dataset.tipMeta = `\u4F7F\u7528 ${fmtDuration(active)}`;
      col.dataset.tipDetail = day.top_app ? `\u6700\u5E38\u7528\uFF1A${displayAppName(day.top_app)}` : "\u6682\u65E0\u8BB0\u5F55";
      col.dataset.tipColor = day.top_app ? colorFor(day.top_app) : "#d8d1c0";
      col.title = `\u67E5\u770B ${fmtDayLong(day.date)} \u7684\u65F6\u95F4\u7EBF`;
      col.innerHTML = `<span class="bar-area"><span class="week-bar${active ? "" : " empty"}" style="height:${barHeight.toFixed(1)}px">${parts.join("")}</span></span>
      <span class="week-day">${day.weekday}</span>
      <span class="week-date">${day.day}</span>`;
      chart.appendChild(col);
    }
    setText("weekTotal", fmtDuration(data.week_active_seconds || 0, "compact"));
    const selectedDayInfo = days.find((d) => d.date === state.selectedDay);
    const note = $("#weekNote");
    if (note) note.textContent = "\u70B9\u51FB\u5E94\u7528\u8272\u6BB5\u67E5\u770B\u65F6\u6BB5\uFF0C\u70B9\u51FB\u67F1\u5E95\u5207\u6362\u5F53\u5929";
    applyWeekDetailHighlight(state.hoveredRecentApp, state.hoveredRecentDate);
  }
  function renderWeekLines(data) {
    const svg = $("#weekLineChart");
    const legend = $("#weekLineLegend");
    const days = data.daily || [];
    const allSeries = Array.isArray(data.week_apps) ? data.week_apps : [];
    if (!state.weekLineInitialized && allSeries.length) {
      allSeries.slice(8).forEach((item) => state.weekLineHidden.add(item.name));
      state.weekLineInitialized = true;
    }
    const series = allSeries.filter((item) => !state.weekLineHidden.has(item.name));
    if (!allSeries.length) {
      svg.innerHTML = `<text x="360" y="106" text-anchor="middle" class="week-line-empty">\u6682\u65E0\u5E94\u7528\u6570\u636E</text>`;
      legend.innerHTML = "";
      setText("weekLineNote", "\u9ED8\u8BA4\u663E\u793A\u524D 8 \u4E2A\u5E94\u7528\uFF0C\u70B9\u51FB\u56FE\u4F8B\u663E\u793A\u66F4\u591A");
      return;
    }
    const width = 720;
    const height = 220;
    const left = 38;
    const right = 12;
    const top = 12;
    const bottom = 28;
    const plotW = width - left - right;
    const plotH = height - top - bottom;
    const maxValue = Math.max(1, ...allSeries.flatMap((item) => item.seconds || []));
    const step = maxValue > 4 * 3600 ? 3600 : maxValue > 2 * 3600 ? 1800 : 900;
    const axisMax = Math.max(step * 2, Math.ceil(maxValue / step) * step);
    const x = (index) => left + index / Math.max(1, days.length - 1) * plotW;
    const y = (value) => top + plotH - Math.max(0, value) / axisMax * plotH;
    const parts = [];
    for (let i = 0; i <= 4; i++) {
      const value = axisMax * (4 - i) / 4;
      const yy = top + plotH * i / 4;
      parts.push(`<line x1="${left}" x2="${width - right}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" class="week-line-grid"/>`);
      parts.push(`<text x="${left - 7}" y="${(yy + 2.5).toFixed(1)}" text-anchor="end" class="week-line-axis-text">${esc(fmtDuration(value, "compact"))}</text>`);
    }
    const selectedIndex = days.findIndex((day) => day.date === state.selectedDay);
    if (selectedIndex >= 0) {
      parts.push(`<line x1="${x(selectedIndex).toFixed(1)}" x2="${x(selectedIndex).toFixed(1)}" y1="${top}" y2="${top + plotH}" class="week-line-selected"/>`);
    }
    days.forEach((day, index) => {
      parts.push(`<text x="${x(index).toFixed(1)}" y="${height - 8}" text-anchor="middle" class="week-line-day">${esc(day.weekday)}</text>`);
      parts.push(`<text x="${x(index).toFixed(1)}" y="${height - 20}" text-anchor="middle" class="week-line-date">${esc(day.day)}</text>`);
    });
    for (const item of series) {
      const values = days.map((_, index) => Number(item.seconds?.[index] || 0));
      const color = colorFor(item.name);
      const path = values.map((value, index) => `${index ? "L" : "M"} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
      parts.push(`<path d="${path}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="week-line-path" data-week-line="${esc(item.name)}"/>`);
      values.forEach((value, index) => {
        if (value <= 0) return;
        parts.push(`<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="2.6" fill="${color}" class="week-line-point" data-week-line="${esc(item.name)}"><title>${esc(item.name)} \xB7 ${esc(fmtDayLong(days[index].date))} \xB7 ${esc(fmtDuration(value))}</title></circle>`);
      });
    }
    svg.innerHTML = parts.join("");
    legend.innerHTML = allSeries.map((item) => {
      const hidden = state.weekLineHidden.has(item.name);
      return `<button type="button" class="week-line-leg${hidden ? " off" : ""}" data-week-line-toggle="${esc(item.name)}" title="${esc(item.name)} \xB7 ${esc(fmtDuration(item.total, "compact"))}">
      <i style="--line-color:${colorFor(item.name)}"></i><span>${esc(item.name)}</span><b>${fmtDuration(item.total, "compact")}</b>
    </button>`;
    }).join("");
    setText("weekLineNote", "\u9ED8\u8BA4\u663E\u793A\u524D 8 \u4E2A\u5E94\u7528\uFF0C\u70B9\u51FB\u56FE\u4F8B\u663E\u793A\u66F4\u591A");
  }
  function highlightWeekLine(name) {
    const svg = $("#weekLineChart");
    if (!svg) return;
    const active = Boolean(name);
    svg.classList.toggle("week-line-hover", active);
    svg.querySelectorAll("[data-week-line]").forEach((node) => {
      const match = active && node.dataset.weekLine === name;
      node.classList.toggle("week-line-match", match);
      node.classList.toggle("week-line-dim", active && !match);
    });
  }

  // src/render.js
  function updateClock() {
    const now = /* @__PURE__ */ new Date();
    setText("nowClock", `${pad(now.getHours())}:${pad(now.getMinutes())}`);
    if (state.data && state.data.live && state.data.live.status === "active" && !state.dead) {
      const elapsed = state.liveBase + Math.max(0, (Date.now() - state.liveAt) / 1e3);
      setText("nowElapsed", fmtElapsed(elapsed));
    }
  }
  function render() {
    const data = state.data;
    if (!data) return;
    $("#demoBanner").hidden = !data.demo;
    applyAppearance(data.settings);
    applyBackground(data.background);
    reportNativeChromeMetrics();
    renderStorage(data.storage);
    setText("privacyDataPath", data.data_dir || "\u672C\u673A\u6570\u636E\u76EE\u5F55");
    showPrivacyWelcomeIfNeeded(data.settings);
    maybeStartTour();
    updatePrivacyDatalist(data.app_catalog || []);
    const summary = data.summary;
    const active = summary.active_seconds || 0;
    const top = data.apps && data.apps[0];
    $$("[data-period]").forEach((button) => {
      button.classList.toggle("active", button.dataset.period === state.period);
      button.setAttribute("aria-pressed", button.dataset.period === state.period ? "true" : "false");
    });
    updateHeading();
    const hours = Math.floor(active / 3600);
    const minutes = Math.floor(active % 3600 / 60);
    $("#totalTime").innerHTML = active > 0 && active < 60 ? `<span class="num">${Math.round(active)}</span><span class="unit">\u79D2</span>` : `<span class="num">${hours}</span><span class="unit">\u5C0F\u65F6</span><span class="num">${minutes}</span><span class="unit">\u5206\u949F</span>`;
    $("#rangeLabel").textContent = data.period === "week" ? data.range.label : fmtDayLong(data.anchor);
    renderDelta(summary);
    setText("topAppName", top ? displayAppName(top.name) : "\u8FD8\u6CA1\u6709\u8BB0\u5F55");
    setText("topAppTime", top ? fmtDuration(top.seconds) : "\u2014");
    setText("focusRatio", summary.recorded_seconds > 0 ? `${Math.round(summary.focus_ratio)}%` : "\u2014");
    setText("switchCount", summary.recorded_seconds > 0 ? `${summary.switches} \u6B21` : "\u2014");
    setText("longestFocus", summary.longest_seconds > 0 ? `\u6700\u957F\u4E13\u6CE8 ${fmtDuration(summary.longest_seconds, "compact")}` : "\u6700\u957F\u4E13\u6CE8 \u2014");
    setText("heroFootText", active > 0 ? `\u5DF2\u6709 ${summary.app_count} \u4E2A\u5E94\u7528\u88AB\u8BB0\u5F55 \xB7 \u6570\u636E\u53EA\u7559\u5728\u672C\u673A` : "\u6BCF\u4E00\u6BB5\u4E13\u6CE8\uFF0C\u90FD\u503C\u5F97\u88AB\u770B\u89C1");
    renderLive(data.live || {});
    renderTimeline(data);
    renderRanking(data);
    renderGoalSummary(data);
    renderWeek(data);
    renderRecent(data);
    renderInsights(data);
    if (state.candleMode === "intraday") {
      if (state.intradayDay !== state.selectedDay || !state.intradayData) loadIntraday();
    } else if (state.candleDay !== state.selectedDay || !state.candleData) {
      loadCandles();
    }
    if (!state.trendLoaded && !state.trendFailed) loadFocusTrend();
    setText("rankPeriod", data.period === "week" ? "\u672C\u5468" : "\u4ECA\u5929");
    $("#timelineDate").textContent = timelineLabel(data);
    $("#nextDay").disabled = state.selectedDay >= state.today;
    $("#prevDay").disabled = false;
    updateTopDate();
    updateLiveChip(data.live || {});
    syncCalendarSelection();
    scheduleActiveNav();
    scheduleFloatingScrollbar();
    $("#refreshBtn").classList.remove("spinning");
  }
  function updateHeading() {
    setText("greeting", state.dead ? "\u8BB0\u5F55\u5DF2\u505C\u6B62\uFF0C" : greeting());
    if (state.dead) {
      setText("pageTitle", "\u65F6\u9685\u5DF2\u9000\u51FA");
      return;
    }
    const isToday = state.selectedDay === state.today;
    if (state.period === "week") {
      setText("pageTitle", isToday ? "\u8FD9\u4E00\u5468\uFF0C\u65F6\u95F4\u53BB\u4E86\u54EA\u91CC\uFF1F" : "\u56DE\u770B\u8FD9\u4E00\u5468");
    } else {
      setText("pageTitle", isToday ? "\u4ECA\u5929\uFF0C\u65F6\u95F4\u53BB\u4E86\u54EA\u91CC\uFF1F" : "\u56DE\u770B\u8FD9\u4E00\u5929");
    }
  }
  function renderDelta(summary) {
    const node = $("#heroDelta");
    if (summary.active_seconds === 0) {
      node.textContent = "\u8FD9\u6BB5\u65F6\u95F4\u8FD8\u6CA1\u6709\u8BB0\u5F55\uFF0C\u53BB\u5FD9\u70B9\u559C\u6B22\u7684\u4E8B\u5427";
      return;
    }
    if (summary.delta_percent === null || summary.delta_percent === void 0) {
      node.textContent = "\u4E0A\u6B21\u540C\u671F\u6CA1\u6709\u8BB0\u5F55\uFF0C\u65E0\u6CD5\u5BF9\u6BD4";
      return;
    }
    const value = summary.delta_percent;
    const compare = state.period === "week" ? "\u8F83\u4E0A\u5468\u540C\u671F" : "\u8F83\u6628\u65E5\u540C\u671F";
    const direction = value > 0 ? "up" : value < 0 ? "down" : "same";
    const arrow = direction === "up" ? "\u2191" : direction === "down" ? "\u2193" : "\u2192";
    const label = value === 0 ? "\u6301\u5E73" : `${arrow} ${Math.abs(value).toFixed(1)}%`;
    node.innerHTML = `<span class="delta-badge ${direction === "down" ? "down" : ""}">${label}</span><span>${compare}</span>`;
  }
  function renderLive(live) {
    const data = state.data;
    const nowCard = $(".now-card");
    const icon = $("#nowIcon");
    const wave = $("#nowWave");
    const stateNode = $("#nowState");
    const pauseBtn = $("#pauseBtn");
    const status = live.status || "waiting";
    state.liveBase = live.elapsed || 0;
    state.liveAt = Date.now();
    icon.classList.remove("idle", "paused");
    wave.classList.remove("paused", "idle");
    stateNode.classList.remove("idle", "paused");
    pauseBtn.classList.remove("resume");
    if (status === "active") {
      setText("nowApp", live.app ? displayAppName(live.app) : "\u6B63\u5728\u4F7F\u7528");
      const nowAppNode = $("#nowApp");
      if (nowAppNode) nowAppNode.title = live.app ? appNameTitle(live.app) : "";
      setText("nowTitle", live.title || (live.app ? displayAppName(live.app) : ""));
      setText("nowElapsed", fmtElapsed(live.elapsed || 0));
      setText("nowElapsedLabel", "\u8FDE\u7EED\u4F7F\u7528");
      setText("nowState", "\u6B64\u523B");
      stateNode.querySelector("i")?.remove();
      stateNode.insertAdjacentHTML("afterbegin", "<i></i>");
      icon.innerHTML = appIconMarkup(live.app || "");
      icon.style.setProperty("--app-color", colorFor(live.app || ""));
      icon.style.background = "";
      icon.style.color = "";
      setText("pauseText", "\u6682\u505C\u8BB0\u5F55");
    } else if (status === "paused" || state.dead) {
      const pausedUntil = !state.dead && live.paused_until ? fmtClock(live.paused_until) : "";
      setText("nowApp", pausedUntil ? "\u5B9A\u65F6\u6682\u505C\u4E2D" : "\u8BB0\u5F55\u5DF2\u6682\u505C");
      setText("nowTitle", state.dead ? "\u670D\u52A1\u5DF2\u9000\u51FA\uFF0C\u53EF\u4EE5\u5173\u95ED\u6B64\u9875\u9762" : pausedUntil ? `\u5C06\u5728 ${pausedUntil} \u81EA\u52A8\u6062\u590D\u8BB0\u5F55\uFF0C\u4E5F\u53EF\u4EE5\u73B0\u5728\u7EE7\u7EED` : "\u5DF2\u505C\u6B62\u5199\u5165\u65B0\u7684\u4F7F\u7528\u8BB0\u5F55");
      setText("nowElapsed", "\u2014");
      setText("nowElapsedLabel", pausedUntil ? `\u6682\u505C\u81F3 ${pausedUntil}` : "\u6682\u505C\u4E2D");
      stateNode.className = "live-state paused";
      stateNode.innerHTML = "<i></i> \u5DF2\u6682\u505C";
      icon.className = "now-app-icon paused";
      icon.textContent = "\u2161";
      wave.classList.add("paused");
      pauseBtn.classList.remove("resume");
      setText("pauseText", state.dead ? "\u5DF2\u505C\u6B62\u8BB0\u5F55" : "\u7EE7\u7EED\u8BB0\u5F55");
      if (!state.dead) pauseBtn.classList.add("resume");
      else pauseBtn.disabled = true;
    } else if (status === "idle") {
      setText("nowApp", "\u6682\u65F6\u79BB\u5F00");
      setText("nowTitle", live.title || "\u6700\u8FD1\u6CA1\u6709\u952E\u76D8\u6216\u9F20\u6807\u6D3B\u52A8");
      setText("nowElapsed", "\u2014");
      setText("nowElapsedLabel", "\u4E0D\u8BA1\u5165\u4F7F\u7528\u65F6\u957F");
      stateNode.className = "live-state idle";
      stateNode.innerHTML = "<i></i> \u6682\u65F6\u79BB\u5F00";
      icon.className = "now-app-icon idle";
      icon.textContent = "\u2301";
      wave.classList.add("idle");
      setText("pauseText", "\u6682\u505C\u8BB0\u5F55");
    } else {
      setText("nowApp", "\u6B63\u5728\u7B49\u5F85\u6D3B\u52A8");
      setText("nowTitle", "\u6253\u5F00\u4E00\u4E2A\u5E94\u7528\uFF0C\u8FD9\u91CC\u4F1A\u5B9E\u65F6\u663E\u793A");
      setText("nowElapsed", "\u2014");
      setText("nowElapsedLabel", "\u7B49\u5F85\u524D\u53F0\u7A97\u53E3");
      stateNode.className = "live-state";
      stateNode.innerHTML = "<i></i> \u6B64\u523B";
      icon.className = "now-app-icon idle";
      icon.textContent = "\xB7";
      wave.classList.add("idle");
      setText("pauseText", "\u6682\u505C\u8BB0\u5F55");
    }
    nowCard.dataset.status = status;
    updateClock();
  }
  function updateLiveChip(live) {
    const chip = $("#liveChip");
    const label = $("#liveLabel");
    chip.classList.remove("paused", "idle");
    if (state.dead) {
      chip.classList.add("paused");
      label.textContent = "\u5DF2\u505C\u6B62";
    } else if (live.status === "paused") {
      chip.classList.add("paused");
      label.textContent = "\u8BB0\u5F55\u5DF2\u6682\u505C";
    } else if (live.status === "idle") {
      chip.classList.add("idle");
      label.textContent = "\u6682\u65F6\u79BB\u5F00";
    } else if (live.status === "waiting") {
      chip.classList.add("idle");
      label.textContent = "\u7B49\u5F85\u6D3B\u52A8";
    } else {
      label.textContent = "\u6B63\u5728\u8BB0\u5F55";
    }
  }
  function timelineLabel(data) {
    const relation = dateRelation(data.focus.date, state.today);
    if (relation) return `${relation} \xB7 ${fmtDay(data.focus.date)}`;
    return fmtDayLong(data.focus.date);
  }

  // src/editing.js
  async function clearAllData() {
    const confirmed = await askConfirm({
      title: "\u6E05\u9664\u5168\u90E8\u8BB0\u5F55",
      message: "\u786E\u5B9A\u8981\u5220\u9664\u5168\u90E8\u4F7F\u7528\u8BB0\u5F55\u5417\uFF1F\u8FD9\u4F1A\u6E05\u7A7A\u65F6\u95F4\u7EBF\u3001\u6392\u884C\u548C\u65E5\u5386\u6570\u636E\uFF0C\u4F46\u4F1A\u4FDD\u7559\u5916\u89C2\u4E0E\u9690\u79C1\u8BBE\u7F6E\u3002\u6B64\u64CD\u4F5C\u65E0\u6CD5\u64A4\u9500\u3002",
      confirmText: "\u6E05\u9664\u8BB0\u5F55"
    });
    if (!confirmed) return;
    const button = $("#clearDataBtn");
    setButtonBusy(button, true, "\u6B63\u5728\u6E05\u9664\u2026");
    try {
      const result = await postJSON("/api/clear-data", { confirm: true });
      closeSettings({ force: true });
      state.expandedRanking = false;
      await load();
      await loadCalendar(state.calendarYear);
      showToast(`\u5DF2\u6E05\u9664\u5168\u90E8\u8BB0\u5F55\uFF08${result.removed} \u6BB5\uFF09`);
    } catch (error) {
      showToast(describeError(error, "\u6E05\u9664\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5"));
    } finally {
      setButtonBusy(button, false);
    }
  }
  function fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
    if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB`;
    return `${n} B`;
  }
  function renderStorage(storage) {
    const node = $("#storageSummary");
    if (!node) return;
    if (!storage) {
      node.textContent = "\u81EA\u52A8\u5907\u4EFD\u6B63\u5728\u51C6\u5907\u2026";
      return;
    }
    const last = storage.last_backup ? new Date(storage.last_backup * 1e3).toLocaleString() : "\u5C1A\u672A\u751F\u6210";
    const lastSaved = storage.last_saved_at ? new Date(storage.last_saved_at * 1e3).toLocaleTimeString() : "\u2014";
    const lang = window.I18N?.current?.() || "zh";
    const labels = lang === "en" ? { records: "Records", entries: "entries \xB7 database", backups: "Auto backups", copies: "copies", latest: "latest", schema: "schema v" } : lang === "ja" ? { records: "\u4F7F\u7528\u8A18\u9332", entries: "\u4EF6 \xB7 \u30C7\u30FC\u30BF\u30D9\u30FC\u30B9", backups: "\u81EA\u52D5\u30D0\u30C3\u30AF\u30A2\u30C3\u30D7", copies: "\u4EF6", latest: "\u6700\u65B0", schema: "\u30B9\u30AD\u30FC\u30DE v" } : { records: "\u4F7F\u7528\u8BB0\u5F55", entries: "\u6BB5 \xB7 \u6570\u636E\u5E93", backups: "\u81EA\u52A8\u5907\u4EFD", copies: "\u4EFD", latest: "\u6700\u8FD1", schema: "\u7ED3\u6784 v" };
    node.innerHTML = `${labels.records} <b>${storage.segments}</b> ${labels.entries} <b>${fmtBytes(storage.db_bytes + storage.wal_bytes)}</b><br>${labels.backups} <b>${storage.backups}</b> ${labels.copies} / ${fmtBytes(storage.backup_bytes)} \xB7 ${labels.latest}\uFF1A${esc(last)} \xB7 ${labels.schema}${storage.schema_version}`;
    setText("dataLastSaved", storage.last_saved_at ? `\u4ECA\u5929 ${lastSaved}` : "\u2014");
    const dbOk = storage.db_ok !== false;
    setText("dataDbState", `${fmtBytes((storage.db_bytes || 0) + (storage.wal_bytes || 0))} \xB7 v${storage.schema_version} \xB7 ${dbOk ? "\u6B63\u5E38" : "\u5F02\u5E38"}`);
    setText("dataSegments", `${storage.segments} \u6BB5`);
    setText("dataBackupState", `${storage.backups} \u4EFD / ${fmtBytes(storage.backup_bytes || 0)}`);
    setText("dataBackupLatest", last);
    const dbNode = $("#dataDbState");
    if (dbNode) dbNode.classList.toggle("bad", !dbOk);
    const backupNode = $("#dataBackupLatest");
    if (backupNode) backupNode.classList.toggle("warn", Boolean(storage.backup_stale));
    const badge = $("#dataHealthBadge");
    if (badge) {
      const bad = !dbOk;
      const warn = !bad && (storage.backup_stale || storage.backup_writable === false);
      badge.textContent = bad ? "\u9700\u8981\u68C0\u67E5" : warn ? "\u6CE8\u610F" : "\u6B63\u5E38";
      badge.classList.toggle("bad", bad);
      badge.classList.toggle("warn", warn);
    }
  }
  function localInputValue(epoch) {
    const d = new Date(epoch * 1e3);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function findSegment(id) {
    return [...state.data?.timeline || [], ...state.data?.recent || []].find((item) => String(item.id) === String(id));
  }
  function openEditSegment(id) {
    const item = findSegment(id);
    if (!item) return;
    state.hoveredRecentId = null;
    state.hoveredRecentApp = null;
    state.hoveredRecentDate = null;
    applyTimelineDetailHighlight("");
    applyWeekDetailHighlight("", "");
    state.editingSegment = item;
    const app = item.kind === "active" ? item.app : "\u79BB\u5F00";
    setText("editMeta", `${fmtDayLong(localISODate(new Date(item.start * 1e3)))} \xB7 ${fmtRange(item.start, item.end)} \xB7 ${fmtDuration(item.duration)}${app ? `
${app}${item.title ? ` \xB7 ${item.title}` : ""}` : ""}`);
    $("#editMeta").style.whiteSpace = "pre-line";
    $("#splitAt").value = localInputValue((item.start + item.end) / 2);
    $("#editModal").hidden = false;
    document.body.classList.add("modal-open");
  }
  function closeEditSegment() {
    $("#editModal").hidden = true;
    document.body.classList.remove("modal-open");
    state.editingSegment = null;
  }
  async function editSegmentAction(action, extra = {}) {
    const item = state.editingSegment;
    if (!item) return;
    if (action === "delete") {
      const confirmed = await askConfirm({
        title: "\u5220\u9664\u8FD9\u6BB5\u8BB0\u5F55",
        message: "\u786E\u5B9A\u5220\u9664\u8FD9\u6BB5\u8BB0\u5F55\u5417\uFF1F\u5220\u9664\u540E\u4ECD\u53EF\u5728\u64CD\u4F5C\u5386\u53F2\u4E2D\u64A4\u9500\uFF08\u6700\u8FD1 10 \u6B65\uFF09\u3002",
        confirmText: "\u5220\u9664"
      });
      if (!confirmed) return;
    }
    if (action === "merge") {
      const confirmed = await askConfirm({
        title: "\u5408\u5E76\u8BB0\u5F55",
        message: "\u5408\u5E76\u540E\u4E24\u6BB5\u4E4B\u95F4\u7684\u95F4\u9694\u4E5F\u4F1A\u88AB\u7B97\u8FDB\u5F53\u524D\u5E94\u7528\uFF0C\u7EE7\u7EED\u5417\uFF1F\u5408\u5E76\u540E\u4ECD\u53EF\u64A4\u9500\uFF08\u6700\u8FD1 10 \u6B65\uFF09\u3002",
        confirmText: "\u5408\u5E76",
        danger: false
      });
      if (!confirmed) return;
    }
    const payload = { id: item.id, action, ...extra };
    try {
      const result = await postJSON("/api/segment", payload);
      closeEditSegment();
      await load();
      await loadCalendar(state.calendarYear);
      const message = action === "split" ? "\u5DF2\u62C6\u5206" : action === "merge" ? "\u5DF2\u5408\u5E76" : action === "away" ? "\u5DF2\u6539\u6210\u79BB\u5F00" : "\u5DF2\u5220\u9664";
      if (result.undo_token) {
        rememberUndo(result.undo_token);
        showToast(message, { actionLabel: "\u64A4\u9500", duration: 5e3, onAction: undoLastEdit });
      } else {
        showToast(message);
      }
    } catch (error) {
      showToast(describeError(error, "\u7F16\u8F91\u5931\u8D25\uFF0C\u8BF7\u5148\u5237\u65B0\u540E\u91CD\u8BD5"));
    }
  }
  function openManualModal() {
    const end = Date.now() / 1e3;
    $("#manualStart").value = localInputValue(end - 1800);
    $("#manualEnd").value = localInputValue(end);
    $("#manualApp").value = "";
    $("#manualNote").value = "";
    $("#manualModal").hidden = false;
    document.body.classList.add("modal-open");
  }
  function closeManualModal() {
    $("#manualModal").hidden = true;
    document.body.classList.remove("modal-open");
  }
  async function saveManualEntry() {
    const start = $("#manualStart").value;
    const end = $("#manualEnd").value;
    if (!start || !end) {
      showToast("\u8BF7\u586B\u5199\u5F00\u59CB\u548C\u7ED3\u675F\u65F6\u95F4");
      return;
    }
    const button = $("#manualSave");
    button.disabled = true;
    try {
      await postJSON("/api/manual", {
        start,
        end,
        app: $("#manualApp").value.trim() || "\u624B\u52A8\u8BB0\u5F55",
        note: $("#manualNote").value.trim()
      });
      closeManualModal();
      await load();
      await loadCalendar(state.calendarYear);
      showToast("\u79BB\u7EBF\u65F6\u95F4\u5DF2\u8865\u5F55");
    } catch (error) {
      showToast(error.message || "\u8865\u5F55\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u65F6\u95F4\u662F\u5426\u4E0E\u5DF2\u6709\u8BB0\u5F55\u91CD\u53E0");
    } finally {
      button.disabled = false;
    }
  }
  async function downloadBackup(kind, button = null) {
    const labels = {
      json: "\u5B8C\u6574\u5907\u4EFD JSON",
      sqlite: "SQLite \u6570\u636E\u5E93",
      csv: "CSV \u8868\u683C"
    };
    const params2 = kind === "csv" ? `&period=${encodeURIComponent(state.period)}&day=${encodeURIComponent(state.selectedDay)}` : "";
    setButtonBusy(button, true, "\u6B63\u5728\u51C6\u5907\u2026");
    let result = null;
    try {
      result = await postJSON(`/api/save-backup?kind=${kind}${params2}`, { kind });
    } catch (error) {
      showToast(describeError(error, `\u4FDD\u5B58${labels[kind]}\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5`));
      setButtonBusy(button, false);
      return;
    }
    setButtonBusy(button, false);
    if (result && result.ok) {
      showToast(`\u5DF2\u4FDD\u5B58${labels[kind]}\u5230\uFF1A${result.path}`);
      return;
    }
    if (result && result.canceled) return;
    if (result && result.fallback === false) {
      showToast(`\u4FDD\u5B58${labels[kind]}\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5`);
      return;
    }
    if (kind === "json") window.location.assign("/api/backup.json");
    else if (kind === "sqlite") window.location.assign("/api/backup.sqlite");
    else window.location.assign(`/api/export.csv?period=${encodeURIComponent(state.period)}&day=${encodeURIComponent(state.selectedDay)}`);
    showToast(`\u6B63\u5728\u4E0B\u8F7D${labels[kind]}`);
  }
  async function backupNow() {
    const button = $("#backupNowBtn");
    setButtonBusy(button, true, "\u6B63\u5728\u5907\u4EFD\u2026");
    try {
      const result = await postJSON("/api/backup-now", {});
      if (state.data) state.data.storage = result.storage;
      renderStorage(result.storage);
      showToast(`\u5DF2\u521B\u5EFA\u5907\u4EFD\uFF1A${result.path}`);
    } catch (error) {
      showToast(describeError(error, "\u5907\u4EFD\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5"));
    } finally {
      setButtonBusy(button, false);
    }
  }
  async function openBackupFolder() {
    try {
      await postJSON("/api/open-backups", {});
      showToast("\u5DF2\u6253\u5F00\u5907\u4EFD\u6587\u4EF6\u5939");
    } catch (error) {
      showToast(describeError(error, "\u65E0\u6CD5\u6253\u5F00\u5907\u4EFD\u6587\u4EF6\u5939"));
    }
  }
  async function mergeBackupFile(file) {
    if (!file) return;
    const button = $("#mergeBackupBtn");
    try {
      const doc = JSON.parse(await file.text());
      const confirmed = await askConfirm({
        title: "\u5408\u5E76\u5907\u4EFD",
        message: "\u53EA\u4F1A\u8FFD\u52A0\u5907\u4EFD\u4E2D\u5C1A\u4E0D\u5B58\u5728\u7684\u8BB0\u5F55\uFF0C\u4E0D\u4F1A\u5220\u9664\u5F53\u524D\u6570\u636E\u3002\u7EE7\u7EED\u5417\uFF1F",
        confirmText: "\u5408\u5E76"
      });
      if (!confirmed) return;
      setButtonBusy(button, true, "\u6B63\u5728\u5408\u5E76\u2026");
      const result = await postJSON("/api/merge", { backup: doc });
      await load({ silent: true });
      await loadCalendar(state.calendarYear);
      showToast(`\u5DF2\u5408\u5E76 ${result.inserted ?? 0} \u6761\u8BB0\u5F55`);
    } catch (error) {
      showToast(describeError(error, "\u5408\u5E76\u5931\u8D25\uFF1A\u4E0D\u662F\u6709\u6548\u7684\u65F6\u9685\u5907\u4EFD\u6587\u4EF6"));
    } finally {
      setButtonBusy(button, false);
      $("#mergeFileInput").value = "";
    }
  }
  async function repairData() {
    const button = $("#repairDataBtn");
    const confirmed = await askConfirm({
      title: "\u68C0\u67E5\u5E76\u4FEE\u590D\u6570\u636E",
      message: "\u4F1A\u68C0\u67E5\u6570\u636E\u5E93\u5B8C\u6574\u6027\u3001\u6574\u7406\u7D22\u5F15\u5E76\u56DE\u6536\u7A7A\u95F2\u9875\u3002\u5F53\u524D\u6570\u636E\u4E0D\u4F1A\u5220\u9664\u3002",
      confirmText: "\u5F00\u59CB\u68C0\u67E5"
    });
    if (!confirmed) return;
    setButtonBusy(button, true, "\u68C0\u67E5\u4E2D\u2026");
    try {
      const result = await postJSON("/api/repair", {});
      showToast(result.ok ? "\u6570\u636E\u5E93\u68C0\u67E5\u901A\u8FC7\uFF0C\u5DF2\u5B8C\u6210\u6574\u7406" : `\u68C0\u67E5\u53D1\u73B0\u95EE\u9898\uFF1A${result.check || "\u672A\u77E5"}`);
      await load({ silent: true });
    } catch (error) {
      showToast(describeError(error, "\u6570\u636E\u4FEE\u590D\u5931\u8D25"));
    } finally {
      setButtonBusy(button, false);
    }
  }
  async function restoreBackupFile(file) {
    if (!file) return;
    const restoreButton = $("#restoreBtn");
    let busy = false;
    try {
      const text = await file.text();
      const doc = JSON.parse(text);
      const confirmed = await askConfirm({
        title: "\u6062\u590D\u5907\u4EFD",
        message: "\u6062\u590D\u5907\u4EFD\u4F1A\u8986\u76D6\u5F53\u524D\u5168\u90E8\u4F7F\u7528\u8BB0\u5F55\u548C\u8BBE\u7F6E\u3002\u786E\u5B9A\u7EE7\u7EED\u5417\uFF1F\u5F53\u524D\u6570\u636E\u4F1A\u5148\u81EA\u52A8\u5907\u4EFD\u3002",
        confirmText: "\u6062\u590D"
      });
      if (!confirmed) return;
      busy = true;
      setButtonBusy(restoreButton, true, "\u6B63\u5728\u6062\u590D\u2026");
      const result = await postJSON("/api/restore", { confirm: true, backup: doc });
      closeSettings({ force: true });
      await load();
      await loadCalendar(state.calendarYear);
      showToast(`\u5DF2\u6062\u590D ${result.imported} \u6BB5\u8BB0\u5F55`);
    } catch (error) {
      showToast(describeError(error, "\u6062\u590D\u5931\u8D25\uFF1A\u4E0D\u662F\u6709\u6548\u7684\u65F6\u9685\u5907\u4EFD\u6587\u4EF6"));
    } finally {
      if (busy) setButtonBusy(restoreButton, false);
      $("#restoreFileInput").value = "";
    }
  }
  async function quitApp() {
    const confirmed = await askConfirm({
      title: "\u9000\u51FA\u65F6\u9685",
      message: "\u786E\u5B9A\u8981\u9000\u51FA\u65F6\u9685\u5417\uFF1F\u9000\u51FA\u540E\u4F1A\u505C\u6B62\u8BB0\u5F55\uFF0C\u4F46\u5DF2\u7ECF\u4FDD\u5B58\u7684\u6570\u636E\u4E0D\u4F1A\u4E22\u5931\u3002",
      confirmText: "\u9000\u51FA\u7A0B\u5E8F"
    });
    if (!confirmed) return;
    try {
      await postJSON("/api/quit", {});
    } catch (error) {
    }
    state.dead = true;
    clearInterval(state.timer);
    closeSettings({ force: true });
    updateHeading();
    renderLive({ status: "paused" });
    updateLiveChip({ status: "paused" });
    $("#errorBanner").hidden = true;
    showToast("\u65F6\u9685\u5DF2\u9000\u51FA\uFF0C\u53EF\u4EE5\u5173\u95ED\u8FD9\u4E2A\u9875\u9762\u4E86");
  }

  // src/shortcuts.js
  var SHORTCUT_ACTIONS = [
    { key: "prev_day", label: "\u524D\u4E00\u5929", hint: "\u5207\u6362\u5230\u524D\u4E00\u5929", fallback: "ArrowLeft" },
    { key: "next_day", label: "\u540E\u4E00\u5929", hint: "\u5207\u6362\u5230\u540E\u4E00\u5929", fallback: "ArrowRight" },
    { key: "today", label: "\u56DE\u5230\u4ECA\u5929", hint: "\u8DF3\u56DE\u4ECA\u5929\u7684\u65F6\u95F4\u7EBF", fallback: "T" },
    { key: "toggle_tracking", label: "\u6682\u505C / \u7EE7\u7EED\u8BB0\u5F55", hint: "\u6682\u505C\u6216\u6062\u590D\u8BB0\u5F55", fallback: "Ctrl+P" },
    { key: "focus_search", label: "\u805A\u7126\u5E94\u7528\u641C\u7D22", hint: "\u805A\u7126\u5E94\u7528\u7528\u65F6\u641C\u7D22\u6846", fallback: "/" },
    { key: "help", label: "\u67E5\u770B\u5FEB\u6377\u952E\u63D0\u793A", hint: "\u6253\u5F00\u8BBE\u7F6E\u4E2D\u7684\u5FEB\u6377\u952E\u9875", fallback: "?" },
    { key: "command_palette", label: "\u547D\u4EE4\u9762\u677F", hint: "\u641C\u7D22\u5E94\u7528\u3001\u9875\u9762\u548C\u64CD\u4F5C", fallback: "Ctrl+K" },
    { key: "undo", label: "\u64A4\u9500\u4E0A\u4E00\u6B65", hint: "\u56DE\u9000\u6700\u8FD1\u4E00\u6B21\u65F6\u95F4\u7EBF\u7F16\u8F91", fallback: "Ctrl+Z" }
  ];
  var SHORTCUT_DEFAULTS = Object.fromEntries(SHORTCUT_ACTIONS.map((item) => [item.key, item.fallback]));
  var RESERVED_SHORTCUTS = /* @__PURE__ */ new Set([
    "Escape",
    "Tab",
    "Enter",
    "Backspace",
    "Delete",
    "Ctrl+W",
    "Ctrl+R",
    "Ctrl+T",
    "Ctrl+Shift+I",
    "Ctrl+Shift+J",
    "Ctrl+Shift+C",
    "Alt+F4",
    "F5",
    "Ctrl+Shift+Esc"
  ]);
  var SHORTCUT_KEY_LABELS = {
    ArrowLeft: "\u2190",
    ArrowRight: "\u2192",
    ArrowUp: "\u2191",
    ArrowDown: "\u2193",
    Space: "Space",
    PageUp: "PageUp",
    PageDown: "PageDown"
  };
  function normalizeShortcut(event) {
    const key = String(event.key || "");
    if (["Control", "Alt", "Shift", "Meta"].includes(key)) return "";
    const parts = [];
    if (event.ctrlKey || event.metaKey) parts.push("Ctrl");
    if (event.altKey) parts.push("Alt");
    if (event.shiftKey && key !== "?") parts.push("Shift");
    let name = key === " " ? "Space" : key;
    if (name === "Esc") name = "Escape";
    if (name.length === 1) name = name.toUpperCase();
    parts.push(name);
    return parts.join("+");
  }
  function shortcutLabel(binding) {
    return String(binding || "").split("+").map((part) => SHORTCUT_KEY_LABELS[part] || part).join(" + ");
  }
  function currentShortcut(action) {
    return state.shortcuts[action] || SHORTCUT_DEFAULTS[action] || "";
  }
  function loadShortcuts(settings = null) {
    const saved = settings?.shortcuts;
    const next = { ...SHORTCUT_DEFAULTS };
    if (saved && typeof saved === "object") {
      for (const action of SHORTCUT_ACTIONS) {
        const value = saved[action.key];
        if (typeof value === "string" && value.trim()) next[action.key] = value.trim();
      }
    }
    state.shortcuts = next;
  }
  function renderShortcutSettings() {
    const box = $("#shortcutsSettings");
    if (!box) return;
    box.innerHTML = SHORTCUT_ACTIONS.map((action) => {
      const binding = currentShortcut(action.key);
      const capturing = state.shortcutCapture === action.key;
      const label = capturing ? "\u6309\u4E0B\u65B0\u5FEB\u6377\u952E\u2026" : shortcutLabel(binding);
      const isDefault = binding === action.fallback;
      return `<div class="shortcut-row" data-shortcut-row="${action.key}">
      <div><b>${esc(action.label)}</b><small>${esc(action.hint)}</small></div>
      <button class="shortcut-key${capturing ? " capturing" : ""}" type="button"
        data-shortcut-capture="${action.key}" aria-label="\u4FEE\u6539${esc(action.label)}\u5FEB\u6377\u952E">${esc(label)}</button>
      <button class="shortcut-reset" type="button" data-shortcut-reset="${action.key}" ${isDefault ? "hidden" : ""}>\u6062\u590D\u9ED8\u8BA4</button>
    </div>`;
    }).join("") + `<div class="shortcut-row">
      <div><b>\u5173\u95ED\u5F39\u7A97 / \u6E05\u7A7A\u641C\u7D22</b><small>\u56FA\u5B9A\u952E\uFF0C\u907F\u514D\u8BEF\u6539\u540E\u65E0\u6CD5\u5173\u95ED\u5F39\u7A97</small></div>
      <button class="shortcut-key fixed" type="button" disabled>Esc</button>
      <span></span>
    </div>`;
  }
  function refreshShortcutSettings() {
    renderShortcutSettings();
    refreshSettingsDirty();
  }

  // src/settings.js
  function renderChangelog() {
    const current = state.data?.version || APP_CHANGELOG[0].version;
    setText("changelogVersion", `v${current}`);
    const changelogHtml = APP_CHANGELOG.map((entry, index) => `
    <details${index === 0 ? " open" : ""}>
      <summary>
        <span class="version-tag">v${esc(entry.version)}</span>
        <span>${esc(entry.title)}</span>
        <span class="version-date">${esc(entry.date)}</span>
      </summary>
      <ul>${entry.changes.map((change) => `<li>${esc(change)}</li>`).join("")}</ul>
    </details>`).join("");
    $("#changelogList").innerHTML = changelogHtml;
    const manualList = $("#manualChangelogList");
    if (manualList) manualList.innerHTML = changelogHtml;
  }
  function fillSettings() {
    const settings = state.data?.settings || {};
    const idle = String(settings.idle_seconds ?? 120);
    const sample = String(settings.sample_seconds ?? 5);
    const retention = String(settings.retention_days ?? 3650);
    $("#idleSelect").value = ["60", "120", "300", "600"].includes(idle) ? idle : "120";
    $("#fullscreenIdleExemptToggle").checked = settings.fullscreen_idle_exempt !== false;
    $("#sampleSelect").value = ["3", "5", "10", "15"].includes(sample) ? sample : "5";
    $("#retentionInput").value = retention;
    $("#autostartToggle").checked = Boolean(state.data?.autostart?.enabled);
    $("#lowMemoryToggle").checked = settings.low_memory_mode === true;
    $("#autostartToggle").disabled = false;
    syncAutostartHint();
    $("#closeBehaviorSelect").value = ["tray", "quit", "ask"].includes(settings.close_behavior) ? settings.close_behavior : "tray";
    $("#undoSteps").value = String(Math.max(3, Math.min(32, Math.round(Number(settings.undo_steps) || 10))));
    $("#motionFollowSystem").checked = settings.motion_follow_system !== false;
    $("#motionEntrance").checked = settings.motion_entrance !== false;
    $("#motionBoot").checked = settings.motion_boot !== false;
    $("#motionCharts").checked = settings.motion_charts !== false;
    const nightToneRaw = Number(settings.night_panel_tone);
    const nightTone = Number.isFinite(nightToneRaw) ? Math.max(0, Math.min(100, Math.round(nightToneRaw))) : 50;
    $("#nightPanelTone").value = String(nightTone);
    applyNightPanelTone(nightTone);
    $("#notifyDailyToggle").checked = Boolean(settings.notify_daily);
    $("#notifyDailyTime").value = /^\d{2}:\d{2}$/.test(settings.notify_daily_time || "") ? settings.notify_daily_time : "22:00";
    $("#notifyWeeklyToggle").checked = Boolean(settings.notify_weekly);
    $("#notifyWeeklyDay").value = String(Math.max(1, Math.min(7, Number(settings.notify_weekly_day) || 1)));
    $("#notifyWeeklyTime").value = /^\d{2}:\d{2}$/.test(settings.notify_weekly_time || "") ? settings.notify_weekly_time : "09:00";
    $("#notifyGoalsToggle").checked = settings.notify_goals !== false;
    $("#diagnosticsEnabledToggle").checked = settings.diagnostics_enabled !== false;
    $("#diagnosticsFullTitleToggle").checked = settings.diagnostics_full_title === true;
    state.goals = normalizeGoals(settings.goals);
    $("#notifySupport").textContent = state.data?.notify_supported ? "\u53EF\u9009\uFF0C\u9ED8\u8BA4\u5173\u95ED" : "\u5F53\u524D\u8FD0\u884C\u65B9\u5F0F\u4E0D\u652F\u6301\u6258\u76D8\u901A\u77E5";
    $("#bootAnimationToggle").checked = settings.boot_animation !== false;
    $("#bootSoundToggle").checked = settings.boot_sound !== false;
    $("#bootStyleSelect").value = ["classic", "hypergryph", "custom"].includes(settings.boot_style) ? settings.boot_style : "classic";
    syncCustomBootControls();
    syncBootSoundControls();
    $("#languageSelect").value = ["zh", "en", "ja"].includes(settings.language) ? settings.language : "zh";
    const fontScale = Math.max(90, Math.min(120, Math.round(Number(settings.font_scale) || 100)));
    $("#fontScaleRange").value = String(fontScale);
    syncFontScaleControl(fontScale);
    $("#appIconStyle").value = settings.app_icon_style === "native" ? "native" : "simple";
    applyAppearance(settings);
    applyFontGroupScales(settings);
    applyBackground(state.data?.background);
    renderPrivacyUI();
    renderStorage(state.data?.storage);
    loadShortcuts(settings);
    renderShortcutSettings();
    renderGoalSettings();
    renderGoalTargets();
  }
  function openChangelog() {
    renderChangelog();
    $("#changelogModal").hidden = false;
    document.body.classList.add("modal-open");
  }
  function closeChangelog() {
    $("#changelogModal").hidden = true;
    if (!state.modalOpen) document.body.classList.remove("modal-open");
  }
  function handleSettingsTabKeys(event) {
    const tab = event.target.closest("[data-settings-tab]");
    if (!tab) return;
    const tabs = $$("[data-settings-tab]");
    const index = tabs.indexOf(tab);
    if (index < 0) return;
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const target = tabs[next];
    activateSettingsTab(target.dataset.settingsTab);
    target.focus();
  }
  function activateSettingsTab(name) {
    const valid = ["general", "privacy", "appearance", "data", "shortcuts", "goals", "diagnostics", "manual"];
    const tab = valid.includes(name) ? name : "general";
    state.settingsTab = tab;
    $$("[data-settings-tab]").forEach((button) => {
      const active = button.dataset.settingsTab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    $$("[data-settings-panel]").forEach((panel) => {
      panel.classList.toggle("active", panel.dataset.settingsPanel === tab);
    });
    const body = $("#settingsModal .modal-body");
    if (body) body.scrollTop = 0;
    syncDiagnosticsPolling();
    if (tab === "diagnostics") loadIdentityMappings();
    if (tab === "manual") renderChangelog();
  }
  function settingsFormSnapshot() {
    const value = (id) => document.getElementById(id)?.value ?? "";
    return JSON.stringify({
      language: value("languageSelect"),
      font_scale: Number(value("fontScaleRange")),
      font_scale_small: Number(value("fontScaleSmall")),
      font_scale_body: Number(value("fontScaleBody")),
      font_scale_large: Number(value("fontScaleLarge")),
      app_icon_style: value("appIconStyle"),
      idle_seconds: Number(value("idleSelect")),
      fullscreen_idle_exempt: Boolean($("#fullscreenIdleExemptToggle")?.checked),
      sample_seconds: Number(value("sampleSelect")),
      retention_days: Number(value("retentionInput")),
      boot_animation: Boolean($("#bootAnimationToggle")?.checked),
      boot_style: value("bootStyleSelect"),
      boot_sound: Boolean($("#bootSoundToggle")?.checked),
      close_behavior: value("closeBehaviorSelect"),
      undo_steps: Number(value("undoSteps")),
      motion_follow_system: Boolean($("#motionFollowSystem")?.checked),
      motion_entrance: Boolean($("#motionEntrance")?.checked),
      motion_boot: Boolean($("#motionBoot")?.checked),
      motion_charts: Boolean($("#motionCharts")?.checked),
      night_panel_tone: Number(value("nightPanelTone")),
      notify_daily: Boolean($("#notifyDailyToggle")?.checked),
      notify_daily_time: value("notifyDailyTime"),
      notify_weekly: Boolean($("#notifyWeeklyToggle")?.checked),
      notify_weekly_day: Number(value("notifyWeeklyDay")),
      notify_weekly_time: value("notifyWeeklyTime"),
      notify_goals: Boolean($("#notifyGoalsToggle")?.checked),
      low_memory_mode: Boolean($("#lowMemoryToggle")?.checked),
      diagnostics_enabled: Boolean($("#diagnosticsEnabledToggle")?.checked),
      diagnostics_full_title: Boolean($("#diagnosticsFullTitleToggle")?.checked),
      goals: state.goals,
      shortcuts: Object.fromEntries(SHORTCUT_ACTIONS.map((action) => [action.key, currentShortcut(action.key)])),
      ...appearanceFromFields()
    });
  }
  function refreshSettingsDirty() {
    const dirty = Boolean(state.settingsBaseline) && settingsFormSnapshot() !== state.settingsBaseline;
    state.settingsDirty = dirty;
    const badge = $("#settingsUnsaved");
    if (badge) badge.hidden = !dirty;
    const save = $("#settingsSave");
    if (save) save.classList.toggle("has-unsaved", dirty);
    return dirty;
  }
  function openSettings() {
    state.lastFocus = document.activeElement;
    fillSettings();
    state.settingsBaseline = settingsFormSnapshot();
    refreshSettingsDirty();
    activateSettingsTab(state.settingsTab);
    $("#settingsModal").hidden = false;
    state.modalOpen = true;
    document.body.classList.add("modal-open");
    syncDiagnosticsPolling();
  }
  function openShortcutsHelp() {
    openSettings();
    activateSettingsTab("shortcuts");
  }
  async function closeSettings({ force = false } = {}) {
    if (state.settingsClosing) return;
    if (!force && refreshSettingsDirty()) {
      state.settingsClosing = true;
      const discard = await askConfirm({
        title: "\u653E\u5F03\u672A\u4FDD\u5B58\u7684\u4FEE\u6539\uFF1F",
        message: "\u8BBE\u7F6E\u8FD8\u6CA1\u6709\u4FDD\u5B58\uFF0C\u5173\u95ED\u540E\u672C\u6B21\u4FEE\u6539\u4F1A\u4E22\u5931\u3002",
        confirmText: "\u653E\u5F03\u4FEE\u6539",
        cancelText: "\u7EE7\u7EED\u7F16\u8F91"
      });
      state.settingsClosing = false;
      if (!discard) return;
    }
    $("#settingsModal").hidden = true;
    state.modalOpen = false;
    stopDiagnosticsPolling();
    state.shortcutCapture = null;
    loadShortcuts(state.data?.settings);
    renderShortcutSettings();
    state.goals = normalizeGoals(state.data?.settings?.goals);
    renderGoalSummary(state.data);
    state.settingsBaseline = null;
    state.settingsDirty = false;
    refreshSettingsDirty();
    document.body.classList.remove("modal-open");
    const savedFontScale = state.data?.settings?.font_scale;
    if (savedFontScale !== void 0) applyFontScale(savedFontScale);
    applyNightPanelTone(state.data?.settings?.night_panel_tone);
    if (state.data?.settings) applyFontGroupScales(state.data.settings);
    if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus();
  }
  async function restartApplication() {
    const dirty = refreshSettingsDirty();
    const confirmed = await askConfirm({
      title: "\u91CD\u542F\u5E94\u7528",
      message: dirty ? "\u5F53\u524D\u6709\u672A\u4FDD\u5B58\u7684\u4FEE\u6539\uFF0C\u91CD\u542F\u4F1A\u4E22\u5931\u8FD9\u4E9B\u4FEE\u6539\u3002\u4ECD\u7136\u91CD\u542F\u5417\uFF1F" : "\u91CD\u542F\u4F1A\u5173\u95ED\u5F53\u524D\u7A97\u53E3\u5E76\u91CD\u65B0\u542F\u52A8\uFF0C\u786E\u5B9A\u73B0\u5728\u91CD\u542F\u5417\uFF1F",
      confirmText: "\u91CD\u542F",
      cancelText: "\u53D6\u6D88"
    });
    if (!confirmed) return;
    showToast("\u6B63\u5728\u91CD\u542F\u65F6\u9685\u2026");
    try {
      const result = await postJSON("/api/restart", {});
      if (!result.ok) throw new Error("restart rejected");
    } catch (error) {
      showToast("\u91CD\u542F\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u624B\u52A8\u91CD\u542F\u65F6\u9685");
    }
  }
  async function saveSettings() {
    const button = $("#settingsSave");
    const nextBootStyle = $("#bootStyleSelect").value;
    if (nextBootStyle === "custom" && !customBootInfo().url) {
      showToast("\u8BF7\u5148\u9009\u62E9\u81EA\u5B9A\u4E49\u52A8\u753B\u6587\u4EF6");
      return;
    }
    button.disabled = true;
    setButtonBusy(button, true, "\u4FDD\u5B58\u4E2D\u2026");
    const previousLanguage = state.data?.settings?.language || "zh";
    const previousLowMemory = state.data?.settings?.low_memory_mode === true;
    const nextLanguage = $("#languageSelect").value;
    const payload = {
      language: nextLanguage,
      font_scale: Number($("#fontScaleRange").value),
      font_scale_small: Number($("#fontScaleSmall").value),
      font_scale_body: Number($("#fontScaleBody").value),
      font_scale_large: Number($("#fontScaleLarge").value),
      app_icon_style: $("#appIconStyle").value,
      idle_seconds: Number($("#idleSelect").value),
      fullscreen_idle_exempt: $("#fullscreenIdleExemptToggle").checked,
      sample_seconds: Number($("#sampleSelect").value),
      retention_days: Number($("#retentionInput").value),
      boot_animation: $("#bootAnimationToggle").checked,
      boot_style: nextBootStyle,
      boot_sound: $("#bootSoundToggle").checked,
      close_behavior: $("#closeBehaviorSelect").value,
      undo_steps: Number($("#undoSteps").value),
      motion_follow_system: $("#motionFollowSystem").checked,
      motion_entrance: $("#motionEntrance").checked,
      motion_boot: $("#motionBoot").checked,
      motion_charts: $("#motionCharts").checked,
      night_panel_tone: Number($("#nightPanelTone").value),
      notify_daily: $("#notifyDailyToggle").checked,
      notify_daily_time: $("#notifyDailyTime").value,
      notify_weekly: $("#notifyWeeklyToggle").checked,
      notify_weekly_day: Number($("#notifyWeeklyDay").value),
      notify_weekly_time: $("#notifyWeeklyTime").value,
      notify_goals: $("#notifyGoalsToggle").checked,
      low_memory_mode: $("#lowMemoryToggle").checked,
      diagnostics_enabled: $("#diagnosticsEnabledToggle").checked,
      diagnostics_full_title: $("#diagnosticsFullTitleToggle").checked,
      goals: state.goals,
      shortcuts: Object.fromEntries(SHORTCUT_ACTIONS.map((action) => [action.key, currentShortcut(action.key)])),
      ...appearanceFromFields()
    };
    try {
      const result = await postJSON("/api/settings", payload);
      if (state.data) state.data.settings = result.settings;
      try {
        localStorage.setItem("timenook.boot_style", ["classic", "hypergryph", "custom"].includes(payload.boot_style) ? payload.boot_style : "classic");
      } catch (error) {
      }
      applyFontScale(result.settings?.font_scale ?? payload.font_scale);
      applyFontGroupScales(result.settings || payload);
      applyMotionPreferences();
      applyLowMemoryMode(result.settings?.low_memory_mode === true);
      applyBackground(state.data?.background);
      applyNightPanelTone(result.settings?.night_panel_tone ?? payload.night_panel_tone);
      state.goals = normalizeGoals(result.settings?.goals);
      loadShortcuts(result.settings || payload);
      renderShortcutSettings();
      state.undoToken = "";
      state.settingsBaseline = settingsFormSnapshot();
      state.settingsDirty = false;
      refreshSettingsDirty();
      if (nextLanguage !== previousLanguage) {
        localStorage.setItem("timenook.lang", nextLanguage);
        closeSettings({ force: true });
        location.reload();
        return;
      }
      closeSettings({ force: true });
      const lowMemoryNow = Boolean(payload.low_memory_mode);
      if (!previousLowMemory && lowMemoryNow) {
        const restartNow = await askConfirm({
          title: "\u4F4E\u5185\u5B58\u6A21\u5F0F\u5DF2\u4FDD\u5B58",
          message: "\u9700\u8981\u91CD\u542F\u65F6\u9685\u624D\u80FD\u771F\u6B63\u5173\u95ED\u786C\u4EF6\u52A0\u901F\u3001\u52A8\u753B\u548C\u542F\u52A8\u97F3\u6548\u3002\u73B0\u5728\u7ACB\u5373\u91CD\u542F\u5417\uFF1F",
          confirmText: "\u7ACB\u5373\u91CD\u542F",
          cancelText: "\u7A0D\u540E"
        });
        if (restartNow) {
          showToast("\u6B63\u5728\u91CD\u542F\u65F6\u9685\u2026");
          try {
            const result2 = await postJSON("/api/restart", {});
            if (!result2.ok) throw new Error("restart rejected");
          } catch (error) {
            showToast("\u91CD\u542F\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u624B\u52A8\u91CD\u542F\u65F6\u9685");
          }
          return;
        }
        showToast("\u4F4E\u5185\u5B58\u6A21\u5F0F\u5DF2\u4FDD\u5B58\uFF0C\u7A0D\u540E\u91CD\u542F\u65F6\u9685\u540E\u751F\u6548");
      } else if (previousLowMemory && !lowMemoryNow) {
        showToast("\u4F4E\u5185\u5B58\u6A21\u5F0F\u5DF2\u5173\u95ED\uFF0C\u91CD\u542F\u65F6\u9685\u540E\u6062\u590D\u786C\u4EF6\u52A0\u901F");
      } else {
        showToast("\u8BBE\u7F6E\u5DF2\u4FDD\u5B58");
      }
      await load({ silent: true });
    } catch (error) {
      showToast(describeError(error, "\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u6570\u503C\u540E\u91CD\u8BD5"));
    } finally {
      setButtonBusy(button, false);
    }
  }
  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(file);
    });
  }
  function encodeWav(audioBuffer) {
    const channels = Math.min(2, audioBuffer.numberOfChannels) || 1;
    const sampleRate = audioBuffer.sampleRate;
    const frames = audioBuffer.length;
    const dataSize = frames * channels * 2;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    const writeText = (offset2, text) => {
      for (let i = 0; i < text.length; i += 1) view.setUint8(offset2 + i, text.charCodeAt(i));
    };
    writeText(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeText(8, "WAVE");
    writeText(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true);
    view.setUint16(34, 16, true);
    writeText(36, "data");
    view.setUint32(40, dataSize, true);
    const source = [];
    for (let ch = 0; ch < channels; ch += 1) source.push(audioBuffer.getChannelData(ch));
    let offset = 44;
    for (let i = 0; i < frames; i += 1) {
      for (let ch = 0; ch < channels; ch += 1) {
        const sample = Math.max(-1, Math.min(1, source[ch][i] || 0));
        view.setInt16(offset, sample < 0 ? sample * 32768 : sample * 32767, true);
        offset += 2;
      }
    }
    return new Blob([view], { type: "audio/wav" });
  }
  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(blob);
    });
  }
  async function applyChosenBootSound(file) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      showToast("\u97F3\u9891\u6587\u4EF6\u592A\u5927\uFF0C\u8BF7\u9009\u62E9 25MB \u4EE5\u5185\u7684\u6587\u4EF6");
      return;
    }
    const button = $("#bootCustomSoundChoose");
    button.disabled = true;
    const oldText = button.textContent;
    button.textContent = "\u5904\u7406\u4E2D\u2026";
    let context = null;
    try {
      context = new (window.AudioContext || window.webkitAudioContext)();
      const decoded = await context.decodeAudioData(await file.arrayBuffer());
      if (!Number.isFinite(decoded.duration) || decoded.duration > 12.5) {
        showToast("\u97F3\u6548\u592A\u957F\u4E86\uFF0C\u8BF7\u9009\u62E9 12 \u79D2\u4EE5\u5185\u7684\u97F3\u9891");
        return;
      }
      const wav = encodeWav(decoded);
      const dataUrl = await blobToDataURL(wav);
      const result = await postJSON("/api/boot-sound", { data: dataUrl, type: "audio/wav", name: file.name });
      if (state.data) {
        state.data.boot_sound_media = result.boot_sound_media;
        state.data.settings = result.settings || state.data.settings;
      }
      rememberCustomSound(result.boot_sound_media);
      syncBootSoundControls();
      showToast("\u81EA\u5B9A\u4E49\u542F\u52A8\u97F3\u6548\u5DF2\u66F4\u65B0");
    } catch (error) {
      showToast("\u65E0\u6CD5\u8BFB\u53D6\u8FD9\u4E2A\u97F3\u9891\u6587\u4EF6");
    } finally {
      if (context) {
        try {
          context.close();
        } catch (error) {
        }
      }
      button.disabled = false;
      button.textContent = oldText;
      $("#bootCustomSoundInput").value = "";
    }
  }
  async function removeCustomBootSound() {
    try {
      const result = await postJSON("/api/boot-sound", { action: "remove" });
      if (state.data) {
        state.data.boot_sound_media = result.boot_sound_media;
        state.data.settings = result.settings || state.data.settings;
      }
      rememberCustomSound(null);
      syncBootSoundControls();
      showToast("\u81EA\u5B9A\u4E49\u542F\u52A8\u97F3\u6548\u5DF2\u79FB\u9664");
    } catch (error) {
      showToast("\u79FB\u9664\u81EA\u5B9A\u4E49\u97F3\u6548\u5931\u8D25");
    }
  }
  async function applyChosenBootAnimation(file) {
    if (!file) return;
    const allowed = ["image/gif", "image/webp", "image/png", "image/jpeg", "video/mp4", "video/webm"];
    if (!allowed.includes(file.type)) {
      showToast("\u4E0D\u652F\u6301\u8FD9\u79CD\u6587\u4EF6\u683C\u5F0F");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      showToast("\u6587\u4EF6\u592A\u5927\uFF0C\u8BF7\u9009\u62E9 25MB \u4EE5\u5185\u7684\u6587\u4EF6");
      return;
    }
    const button = $("#bootCustomChoose");
    button.disabled = true;
    const oldText = button.textContent;
    button.textContent = "\u5904\u7406\u4E2D\u2026";
    try {
      const dataUrl = await readFileAsDataURL(file);
      const result = await postJSON("/api/boot-animation", { data: dataUrl, type: file.type, name: file.name });
      if (state.data) {
        state.data.boot_media = result.boot_media;
        state.data.settings = result.settings || state.data.settings;
      }
      rememberCustomBoot(result.boot_media);
      $("#bootStyleSelect").value = "custom";
      syncCustomBootControls();
      showToast("\u81EA\u5B9A\u4E49\u542F\u52A8\u52A8\u753B\u5DF2\u66F4\u65B0");
    } catch (error) {
      showToast("\u81EA\u5B9A\u4E49\u52A8\u753B\u4E0A\u4F20\u5931\u8D25");
    } finally {
      button.disabled = false;
      button.textContent = oldText;
      $("#bootCustomInput").value = "";
    }
  }
  async function removeCustomBootAnimation() {
    try {
      const result = await postJSON("/api/boot-animation", { action: "remove" });
      if (state.data) {
        state.data.boot_media = result.boot_media;
        state.data.settings = result.settings || state.data.settings;
      }
      rememberCustomBoot(null);
      if ($("#bootStyleSelect").value === "custom") $("#bootStyleSelect").value = "classic";
      syncCustomBootControls();
      showToast("\u81EA\u5B9A\u4E49\u52A8\u753B\u5DF2\u79FB\u9664");
    } catch (error) {
      showToast("\u79FB\u9664\u81EA\u5B9A\u4E49\u52A8\u753B\u5931\u8D25");
    }
  }
  async function resetAppearance() {
    const button = $("#resetAppearanceBtn");
    button.disabled = true;
    try {
      const result = await postJSON("/api/settings", {
        panel_opacity: 88,
        chrome_opacity: 82,
        background_veil: 62,
        panel_blur: 16,
        theme_color: "#355f4d",
        theme_mode: "light",
        font_scale: 100,
        font_scale_small: 100,
        font_scale_body: 100,
        font_scale_large: 100,
        app_icon_style: "simple"
      });
      if (state.data) state.data.settings = result.settings;
      applyAppearance(result.settings);
      applyFontScale(100);
      applyFontGroupScales(result.settings);
      fillSettings();
      showToast("\u5916\u89C2\u5DF2\u6062\u590D\u9ED8\u8BA4");
    } catch (error) {
      showToast("\u6062\u590D\u9ED8\u8BA4\u5916\u89C2\u5931\u8D25");
    } finally {
      button.disabled = false;
    }
  }
  function syncAutostartHint() {
    const hint = $("#autostartHint");
    if (!hint) return;
    const info = state.data?.autostart || {};
    hint.textContent = info.stale ? "\u81EA\u542F\u8BB0\u5F55\u6307\u5411\u7684\u65E7\u5B89\u88C5\u4F4D\u7F6E\u5DF2\u4E0D\u5B58\u5728\uFF0C\u5DF2\u81EA\u52A8\u66F4\u65B0\u4E3A\u5F53\u524D\u4F4D\u7F6E\uFF1B\u5982\u4ECD\u65E0\u6548\u8BF7\u5173\u95ED\u518D\u6253\u5F00\u4E00\u6B21\u5F00\u5173\u3002" : "\u767B\u5F55 Windows \u540E\u81EA\u52A8\u5728\u7CFB\u7EDF\u6258\u76D8\u5F00\u59CB\u8BB0\u5F55\u3002";
    hint.classList.toggle("is-warning", Boolean(info.stale));
  }
  async function toggleAutostart() {
    const input = $("#autostartToggle");
    input.disabled = true;
    try {
      const result = await postJSON("/api/autostart", { enabled: input.checked });
      if (state.data) state.data.autostart = result.autostart;
      syncAutostartHint();
      showToast(result.autostart.enabled ? "\u5DF2\u8BBE\u7F6E\u5F00\u673A\u81EA\u542F" : "\u5DF2\u5173\u95ED\u5F00\u673A\u81EA\u542F");
    } catch (error) {
      input.checked = !input.checked;
      showToast("\u5F00\u673A\u81EA\u542F\u8BBE\u7F6E\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
    } finally {
      input.disabled = false;
    }
  }
  async function repairAutostart() {
    try {
      const result = await postJSON("/api/autostart-repair", {});
      if (state.data) state.data.autostart = result.autostart;
      syncAutostartHint();
      return Boolean(result.changed);
    } catch (error) {
      return false;
    }
  }

  // src/ranking.js
  function renderRankCategories() {
    const box = $("#rankCategories");
    if (!box || box.children.length) return;
    const items = [{ key: "all", label: "\u5168\u90E8" }, ...APP_CATEGORIES];
    box.innerHTML = items.map(
      (item) => `<button class="rank-category-chip${item.key === "all" ? " active" : ""}" type="button" data-rank-category="${item.key}">${item.label}</button>`
    ).join("");
  }
  function normalizeGoals(value) {
    if (!Array.isArray(value)) return [];
    const rows = [];
    const seen = /* @__PURE__ */ new Set();
    for (const raw of value) {
      if (!raw || typeof raw !== "object") continue;
      const scope = raw.scope === "category" ? "category" : raw.scope === "app" ? "app" : "";
      const key = String(raw.key || "").trim().slice(0, 120);
      if (!scope || !key) continue;
      if (scope === "category" && !CATEGORY_LABELS[key]) continue;
      const minutes = Math.max(1, Math.min(1440, Math.round(Number(raw.minutes))));
      if (!Number.isFinite(minutes)) continue;
      const marker = `${scope}:${key}`;
      if (seen.has(marker)) continue;
      seen.add(marker);
      rows.push({ scope, key, minutes, enabled: raw.enabled !== false });
      if (rows.length >= 50) break;
    }
    return rows;
  }
  function goalLabel(goal) {
    return goal.scope === "category" ? CATEGORY_LABELS[goal.key] || "\u5176\u4ED6" : displayAppName(goal.key);
  }
  function goalUsage(goal, apps = []) {
    return apps.reduce((total, app) => {
      const match = goal.scope === "category" ? (app.category || "other") === goal.key : app.name === goal.key;
      return match ? total + (Number(app.seconds) || 0) : total;
    }, 0);
  }
  function renderGoalSummary(data) {
    const box = $("#goalSummary");
    if (!box) return;
    const goals = state.goals || [];
    if (!goals.length || data?.period !== "today") {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const apps = data?.apps || [];
    box.hidden = false;
    box.innerHTML = goals.map((goal) => {
      const limit = goal.minutes * 60;
      const used = goalUsage(goal, apps);
      const pct = limit > 0 ? used / limit * 100 : 0;
      const tone = pct >= 100 ? " over" : pct >= 80 ? " warn" : "";
      const label = `${goal.scope === "category" ? "\u5206\u7C7B" : "\u5E94\u7528"} \xB7 ${goalLabel(goal)}`;
      return `<div class="goal-pill${tone}" title="${esc(label)} \u6BCF\u65E5\u4E0A\u9650 ${fmtDuration(limit, "compact")}">
      <b>${esc(goalLabel(goal))}</b>
      <span>${fmtDuration(used, "compact")} / ${fmtDuration(limit, "compact")}</span>
      <span class="goal-bar"><i style="--pct:${Math.min(100, pct).toFixed(1)}%"></i></span>
      <span>${Math.round(pct)}%</span>
    </div>`;
    }).join("");
  }
  function goalTargetOptions(scope) {
    if (scope === "category") {
      return APP_CATEGORIES.map((category) => `<option value="${esc(category.key)}">${esc(category.label)}</option>`).join("");
    }
    const names = /* @__PURE__ */ new Map();
    for (const app of state.data?.apps || []) {
      if (app.name) names.set(app.name, displayAppName(app.name));
    }
    for (const app of state.data?.app_catalog || []) {
      const name = app.name || app.app || "";
      if (name && !names.has(name)) names.set(name, displayAppName(name));
    }
    return [...names.entries()].sort((a, b) => a[1].localeCompare(b[1], "zh")).map(([name, label]) => `<option value="${esc(name)}">${esc(label)}</option>`).join("");
  }
  function renderGoalTargets() {
    const select = $("#goalTarget");
    if (!select) return;
    const previous = select.value;
    const scope = $("#goalScope")?.value || "app";
    select.innerHTML = goalTargetOptions(scope);
    if ([...select.options].some((option) => option.value === previous)) select.value = previous;
  }
  function renderGoalSettings() {
    const box = $("#goalList");
    if (!box) return;
    if (!state.goals.length) {
      box.innerHTML = `<div class="goal-empty">\u8FD8\u6CA1\u6709\u76EE\u6807\u3002\u53EF\u4EE5\u4ECE\u4E0B\u65B9\u6DFB\u52A0\u4E00\u4E2A\u5E94\u7528\u6216\u5206\u7C7B\u7684\u6BCF\u65E5\u4E0A\u9650\u3002</div>`;
      return;
    }
    box.innerHTML = state.goals.map((goal, index) => `
    <div class="goal-row" data-goal-index="${index}">
      <div>
        <b>${esc(goalLabel(goal))}</b>
        <small>${goal.scope === "category" ? "\u5206\u7C7B" : "\u5E94\u7528"} \xB7 \u6BCF\u65E5\u4E0A\u9650 ${fmtDuration(goal.minutes * 60, "compact")}</small>
      </div>
      <label class="switch" title="\u542F\u7528\u8FD9\u4E2A\u76EE\u6807">
        <input type="checkbox" data-goal-toggle="${index}"${goal.enabled ? " checked" : ""}>
        <span class="switch-track" aria-hidden="true"></span>
      </label>
      <button class="goal-delete" type="button" data-goal-delete="${index}">\u5220\u9664</button>
    </div>
  `).join("");
  }
  function addGoalFromForm() {
    const scope = $("#goalScope").value === "category" ? "category" : "app";
    const key = $("#goalTarget").value;
    const minutes = Math.max(1, Math.min(1440, Math.round(Number($("#goalMinutes").value) || 0)));
    if (!key) {
      showToast("\u8BF7\u9009\u62E9\u4E00\u4E2A\u5E94\u7528\u6216\u5206\u7C7B");
      return;
    }
    if (!Number.isFinite(minutes) || minutes < 1) {
      showToast("\u8BF7\u8F93\u5165 1\u20131440 \u4E4B\u95F4\u7684\u5206\u949F\u6570");
      return;
    }
    if (state.goals.some((goal) => goal.scope === scope && goal.key === key)) {
      showToast("\u8FD9\u4E2A\u76EE\u6807\u5DF2\u7ECF\u5B58\u5728");
      return;
    }
    state.goals.push({ scope, key, minutes, enabled: true });
    renderGoalSettings();
    renderGoalSummary(state.data);
    refreshSettingsDirty();
  }
  async function testNotification() {
    const button = $("#notifyTestBtn");
    if (!button) return;
    setButtonBusy(button, true, "\u53D1\u9001\u4E2D\u2026");
    try {
      const result = await postJSON("/api/notify-test", {});
      if (result.supported === false) showToast("\u5F53\u524D\u8FD0\u884C\u65B9\u5F0F\u4E0D\u652F\u6301\u6258\u76D8\u901A\u77E5");
      else if (result.ok) showToast("\u6D4B\u8BD5\u901A\u77E5\u5DF2\u53D1\u9001");
      else showToast("\u901A\u77E5\u6CA1\u6709\u53D1\u51FA\uFF0C\u8BF7\u68C0\u67E5\u7CFB\u7EDF\u901A\u77E5\u8BBE\u7F6E");
    } catch (error) {
      showToast(describeError(error, "\u6D4B\u8BD5\u901A\u77E5\u53D1\u9001\u5931\u8D25"));
    } finally {
      setButtonBusy(button, false);
    }
  }
  function renderRanking(data) {
    const list = $("#rankList");
    const apps = data.apps || [];
    const query = state.rankSearch.trim().toLowerCase();
    const category = state.rankCategory || "all";
    const filtering = Boolean(query) || category !== "all";
    const filtered = filtering ? apps.filter((app) => {
      if (category !== "all" && (app.category || "other") !== category) return false;
      if (!query) return true;
      const display = displayAppName(app.name).toLowerCase();
      const raw = String(app.name || "").toLowerCase();
      const title = String(app.top_title || "").toLowerCase();
      return display.includes(query) || raw.includes(query) || title.includes(query);
    }) : apps;
    const topSeconds = apps.length ? Math.max(1, apps[0].seconds) : 1;
    const visible = filtering ? filtered : state.expandedRanking ? apps : apps.slice(0, 5);
    const percentMode = state.rankPercentMode === "day" ? "day" : "active";
    $$("[data-rank-percent]").forEach((button) => {
      button.classList.toggle("active", button.dataset.rankPercent === percentMode);
    });
    $$("[data-rank-category]").forEach((button) => {
      button.classList.toggle("active", (button.dataset.rankCategory || "all") === category);
    });
    const clear = $("#rankSearchClear");
    if (clear) clear.hidden = !query;
    const count = $("#rankFilterCount");
    if (count) {
      count.hidden = !filtering;
      count.textContent = `\u627E\u5230 ${filtered.length} \u4E2A\u5E94\u7528`;
    }
    list.innerHTML = visible.map((app, index) => {
      const color = colorFor(app.name);
      const label = displayAppName(app.name);
      const labelTitle = appNameTitle(app.name);
      const percent = rankPercent(app.seconds, data);
      const percentLabel = percentMode === "day" ? "\u5360\u5168\u5929" : "\u5360\u4F7F\u7528";
      const width = Math.max(2, Math.round(app.seconds / topSeconds * 100));
      return `<div class="rank-item" title="${esc(labelTitle)}" data-app="${esc(app.name)}">
      <span class="rank-index">${pad(index + 1)}</span>
      <button class="rank-icon rank-color-button" type="button" data-color-app="${esc(app.name)}"
        style="--app-color:${color}" title="\u70B9\u51FB\u8BBE\u7F6E\u5E94\u7528\u989C\u8272\uFF1BShift+\u70B9\u51FB\u6062\u590D\u9ED8\u8BA4"
        aria-label="\u8BBE\u7F6E ${esc(label)} \u7684\u989C\u8272">${appIconMarkup(app)}</button>
      <div class="rank-main">
        <div class="rank-name-row">
          <span class="rank-name" title="${esc(labelTitle)}">${esc(label)}</span>
          <button class="rank-rename" type="button" data-rename-app="${esc(app.name)}"
            data-rename-app-id="${esc(app.id || "")}"
            title="\u91CD\u547D\u540D\u5E94\u7528" aria-label="\u91CD\u547D\u540D ${esc(label)}">
            <svg viewBox="0 0 18 18" aria-hidden="true"><path d="m3.5 14.5 1-3.5 7.7-7.7a1.2 1.2 0 0 1 1.7 0l1.3 1.3a1.2 1.2 0 0 1 0 1.7l-7.7 7.7-3.5 1Z"/><path d="m10.8 4.5 2.7 2.7"/></svg>
          </button>
          <select class="rank-category" data-app="${esc(app.name)}" aria-label="${esc(label)} \u7684\u5206\u7C7B"
            style="--cat-color:${CATEGORY_COLORS[app.category] || CATEGORY_COLORS.other}">
            ${APP_CATEGORIES.map((category2) => `<option value="${category2.key}"${(app.category || "other") === category2.key ? " selected" : ""}>${category2.label}</option>`).join("")}
          </select>
        </div>
        <div class="rank-title">${esc(app.top_title || "")}</div>
        <div class="rank-bar"><i style="width:${width}%;--app-color:${color}"></i></div>
      </div>
      <div class="rank-side"><span class="rank-time">${fmtDuration(app.seconds, "compact")}</span><span class="rank-percent" title="${percentLabel} ${percent.toFixed(1)}%" aria-label="${percentLabel} ${Math.round(percent)}%">${Math.round(percent)}%</span></div>
      <button class="rank-delete" type="button" data-delete-app="${esc(app.name)}"
        title="\u5220\u9664 ${esc(label)} \u7684\u8BB0\u5F55" aria-label="\u5220\u9664 ${esc(label)} \u7684\u8BB0\u5F55">
        <svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3.2 5h11.6M6.2 5V3.3h5.6V5M5 5l.7 10.2h6.6L13 5M7.5 8v4.5M10.5 8v4.5"/></svg>
      </button>
    </div>`;
    }).join("");
    const empty = $("#rankEmpty");
    empty.hidden = (filtering ? filtered.length : apps.length) > 0;
    const emptyTitle = empty.querySelector("p");
    const emptyHint = empty.querySelector("small");
    if (filtering) {
      if (emptyTitle) emptyTitle.textContent = "\u6CA1\u6709\u5339\u914D\u7684\u5E94\u7528";
      if (emptyHint) emptyHint.textContent = "\u8BD5\u8BD5\u539F\u59CB\u8FDB\u7A0B\u540D\uFF0C\u6216\u6E05\u9664\u641C\u7D22\u548C\u5206\u7C7B\u7B5B\u9009";
    } else {
      if (emptyTitle) emptyTitle.textContent = "\u8FD8\u6CA1\u6709\u53EF\u4EE5\u6392\u540D\u7684\u5E94\u7528";
      if (emptyHint) emptyHint.textContent = "\u4F7F\u7528\u4E00\u4F1A\u513F\u7535\u8111\u518D\u56DE\u6765\u770B\u770B";
    }
    list.hidden = (filtering ? filtered.length : apps.length) === 0;
    const showBtn = $("#showAllBtn");
    if (!filtering && apps.length > 5) {
      showBtn.hidden = false;
      showBtn.setAttribute("aria-expanded", state.expandedRanking ? "true" : "false");
      showBtn.innerHTML = `${state.expandedRanking ? "\u6536\u8D77" : `\u67E5\u770B\u5168\u90E8 ${apps.length} \u4E2A\u5E94\u7528`}
      <svg viewBox="0 0 18 18" aria-hidden="true" style="transform:rotate(${state.expandedRanking ? 180 : 0}deg)"><path d="M4 7.5 9 12l5-4.5"/></svg>`;
    } else {
      showBtn.hidden = true;
    }
    if (state.expandedRanking) list.style.maxHeight = "280px";
    else list.style.maxHeight = "";
    applyTimelineAppHighlight(state.hoveredRankApp);
  }

  // src/review.js
  function reviewLang() {
    return window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
  }
  function reviewUi() {
    return REVIEW_UI[reviewLang()];
  }
  function reviewCategoryName(key) {
    return REVIEW_CATEGORY_NAMES[reviewLang()][key] || REVIEW_CATEGORY_NAMES[reviewLang()].other;
  }
  function reviewWeekdayName(index) {
    return REVIEW_WEEKDAYS[reviewLang()][index] || "";
  }
  function reviewDuration(seconds) {
    const value = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(value / 3600);
    const m = Math.floor(value % 3600 / 60);
    if (reviewLang() === "en") return h > 0 ? m ? `${h}h ${m}m` : `${h}h` : `${m}m`;
    if (reviewLang() === "ja") return h > 0 ? m ? `${h}\u6642\u9593${m}\u5206` : `${h}\u6642\u9593` : `${m}\u5206`;
    return h > 0 ? m ? `${h}\u5C0F\u65F6${m}\u5206` : `${h}\u5C0F\u65F6` : `${m}\u5206\u949F`;
  }
  function reviewDeltaText(delta) {
    const ui = reviewUi();
    if (delta === null || delta === void 0) return ui.noCompare;
    const value = Number(delta);
    if (Math.abs(value) < 0.1) return ui.deltaSame;
    const pct = Math.abs(value).toFixed(1);
    return value > 0 ? ui.deltaUp.replace("{pct}", pct) : ui.deltaDown.replace("{pct}", pct);
  }
  function reviewRangeText(summary) {
    const start = parseLocalDate(summary.start_day);
    const end = parseLocalDate(addDays(summary.end_day, -1));
    const locale = reviewLang() === "en" ? "en-US" : reviewLang() === "ja" ? "ja-JP" : "zh-CN";
    if (summary.period === "month") {
      return new Intl.DateTimeFormat(locale, { year: "numeric", month: "long" }).format(start);
    }
    const format = (date) => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(date);
    return `${format(start)} \u2013 ${format(end)}`;
  }
  function reviewMetric(label, value, sub = "", tone = "") {
    return `<div class="review-metric"><span>${esc(label)}</span><strong>${esc(value)}</strong><small class="${tone}">${esc(sub)}</small></div>`;
  }
  function buildReviewInsights(summary) {
    const ui = reviewUi();
    const lang = reviewLang();
    const data = summary.summary;
    const out = [];
    const pick = (zh, en, ja) => lang === "en" ? en : lang === "ja" ? ja : zh;
    if (data.active_seconds <= 0) {
      return [{ tone: "neutral", text: ui.noInsights }];
    }
    if (data.total_delta_percent !== null && data.total_delta_percent !== void 0) {
      const delta = Number(data.total_delta_percent);
      out.push({
        tone: delta < 0 ? "good" : "neutral",
        text: pick(
          `\u672C\u671F\u5171\u4F7F\u7528 ${reviewDuration(data.active_seconds)}\uFF0C\u8F83\u4E0A\u671F${delta >= 0 ? "\u589E\u52A0" : "\u51CF\u5C11"} ${Math.abs(delta).toFixed(1)}%\u3002`,
          `This period totals ${reviewDuration(data.active_seconds)}, ${delta >= 0 ? "up" : "down"} ${Math.abs(delta).toFixed(1)}% from the previous period.`,
          `\u4ECA\u671F\u306F${reviewDuration(data.active_seconds)}\u3001\u524D\u671F\u6BD4${delta >= 0 ? "+" : "-"}${Math.abs(delta).toFixed(1)}%\u3067\u3059\u3002`
        )
      });
    }
    const previousActive = Number(summary.comparison.previous_active_seconds || 0);
    const focusDelta = Number(data.focus_ratio) - Number(summary.comparison.previous_focus_ratio || 0);
    if (previousActive > 0 && Math.abs(focusDelta) >= 1) {
      out.push({
        tone: focusDelta >= 0 ? "good" : "warn",
        text: pick(
          `\u4E13\u6CE8\u5360\u6BD4 ${data.focus_ratio}%\uFF0C\u8F83\u4E0A\u671F${focusDelta >= 0 ? "\u4E0A\u5347" : "\u4E0B\u964D"} ${Math.abs(focusDelta).toFixed(1)} \u4E2A\u767E\u5206\u70B9\u3002`,
          `Focus ratio is ${data.focus_ratio}%, ${focusDelta >= 0 ? "up" : "down"} ${Math.abs(focusDelta).toFixed(1)} points from the previous period.`,
          `\u96C6\u4E2D\u7387\u306F${data.focus_ratio}%\u3001\u524D\u671F\u6BD4${focusDelta >= 0 ? "+" : "-"}${Math.abs(focusDelta).toFixed(1)}\u30DD\u30A4\u30F3\u30C8\u3067\u3059\u3002`
        )
      });
    }
    const rankedCategories = [...summary.categories].filter((row) => row.seconds > 0).sort((a, b) => b.percent - a.percent);
    if (rankedCategories[0]) {
      const top = rankedCategories[0];
      out.push({
        tone: "neutral",
        text: pick(
          `\u5206\u7C7B\u4E2D\u300C${reviewCategoryName(top.key)}\u300D\u5360\u6BD4\u6700\u9AD8\uFF0C\u4E3A ${top.percent}%\u3002`,
          `${reviewCategoryName(top.key)} is the largest category at ${top.percent}%.`,
          `\u30AB\u30C6\u30B4\u30EA\u3067\u306F\u300C${reviewCategoryName(top.key)}\u300D\u304C${top.percent}%\u3067\u6700\u3082\u591A\u304F\u306A\u3063\u3066\u3044\u307E\u3059\u3002`
        )
      });
    }
    const entertainment = summary.categories.find((row) => row.key === "entertainment");
    if (entertainment && (entertainment.percent >= 20 || previousActive > 0 && entertainment.delta_percent >= 4)) {
      out.push({
        tone: "warn",
        text: pick(
          `\u5A31\u4E50\u65F6\u95F4\u5360 ${entertainment.percent}%\uFF0C${entertainment.delta_percent >= 0 ? "\u6BD4\u4E0A\u671F\u6709\u6240\u4E0A\u5347" : "\u6BD4\u4E0A\u671F\u6709\u6240\u4E0B\u964D"}\u3002`,
          `Entertainment accounts for ${entertainment.percent}%, ${entertainment.delta_percent >= 0 ? "up" : "down"} from the previous period.`,
          `\u5A2F\u697D\u6642\u9593\u306F${entertainment.percent}%\u3067\u3001\u524D\u671F\u3088\u308A${entertainment.delta_percent >= 0 ? "\u5897\u52A0" : "\u6E1B\u5C11"}\u3057\u3066\u3044\u307E\u3059\u3002`
        )
      });
    }
    if (data.peak_day) {
      const day = parseLocalDate(data.peak_day);
      const hour = Number(data.peak_hour) || 0;
      out.push({
        tone: "good",
        text: pick(
          `${reviewWeekdayName(day.getDay())}\u6700\u96C6\u4E2D\uFF0C\u4F7F\u7528 ${reviewDuration(data.peak_day_seconds)}\uFF1B\u9AD8\u5CF0\u65F6\u6BB5\u7EA6 ${String(hour).padStart(2, "0")}:00\u2013${String((hour + 1) % 24).padStart(2, "0")}:00\u3002`,
          `${reviewWeekdayName(day.getDay())} was the busiest day at ${reviewDuration(data.peak_day_seconds)}; the peak hour was around ${String(hour).padStart(2, "0")}:00\u2013${String((hour + 1) % 24).padStart(2, "0")}:00.`,
          `${reviewWeekdayName(day.getDay())}\u304C\u6700\u3082\u96C6\u4E2D\u3057\u3066\u304A\u308A\u3001${reviewDuration(data.peak_day_seconds)}\u4F7F\u7528\u3057\u307E\u3057\u305F\u3002\u30D4\u30FC\u30AF\u5E2F\u306F${String(hour).padStart(2, "0")}:00\u2013${String((hour + 1) % 24).padStart(2, "0")}:00\u9803\u3067\u3059\u3002`
        )
      });
    }
    if (data.night_seconds >= 3600) {
      const percent = data.active_seconds ? Math.round(data.night_seconds / data.active_seconds * 100) : 0;
      out.push({
        tone: "warn",
        text: pick(
          `\u6DF1\u591C 22:00\u201306:00 \u4F7F\u7528\u4E86 ${reviewDuration(data.night_seconds)}\uFF0C\u5360\u672C\u671F ${percent}%\u3002`,
          `${reviewDuration(data.night_seconds)} was used late at night (22:00\u201306:00), ${percent}% of this period.`,
          `\u6DF1\u591C 22:00\u201306:00 \u306B${reviewDuration(data.night_seconds)}\u4F7F\u7528\u3057\u3001\u4ECA\u671F\u306E${percent}%\u3092\u5360\u3081\u3066\u3044\u307E\u3059\u3002`
        )
      });
    }
    if (previousActive > 0 && summary.new_apps && summary.new_apps.length) {
      const names = summary.new_apps.slice(0, 3).map((app) => displayAppName(app.name)).join("\u3001");
      out.push({
        tone: "neutral",
        text: pick(
          `\u672C\u671F\u65B0\u51FA\u73B0\uFF1A${names}\u3002`,
          `New this period: ${names}.`,
          `\u4ECA\u671F\u65B0\u3057\u304F\u4F7F\u3063\u305F\u30A2\u30D7\u30EA\uFF1A${names}\u3002`
        )
      });
    }
    if (data.switches > 0) {
      out.push({
        tone: "neutral",
        text: pick(
          `\u5171\u5207\u6362\u5E94\u7528 ${data.switches} \u6B21\uFF0C\u6700\u957F\u8FDE\u7EED\u4F7F\u7528 ${reviewDuration(data.longest_seconds)}\u3002`,
          `${data.switches} app switches; longest continuous use was ${reviewDuration(data.longest_seconds)}.`,
          `\u30A2\u30D7\u30EA\u5207\u308A\u66FF\u3048\u306F${data.switches}\u56DE\u3001\u6700\u9577\u9023\u7D9A\u4F7F\u7528\u306F${reviewDuration(data.longest_seconds)}\u3067\u3057\u305F\u3002`
        )
      });
    }
    return out.slice(0, 6);
  }
  function renderReview(summary, notes = {}) {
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
    const tone = delta === null || delta === void 0 ? "" : delta > 0 ? "up" : delta < 0 ? "down" : "";
    const previousActive = Number(summary.comparison.previous_active_seconds || 0);
    const focusDelta = Math.round((data.focus_ratio - Number(summary.comparison.previous_focus_ratio || 0)) * 10) / 10;
    $("#reviewMetrics").innerHTML = [
      reviewMetric(ui.total, reviewDuration(data.active_seconds), reviewDeltaText(delta), tone),
      reviewMetric(ui.average, reviewDuration(data.daily_average_seconds), ui.appSub.replace("{days}", String(data.active_days))),
      reviewMetric(ui.focus, `${data.focus_ratio}%`, previousActive > 0 ? ui.focusSub.replace("{delta}", String(focusDelta)) : ui.noCompare),
      reviewMetric(ui.appCount, String(data.app_count), ui.appSub.replace("{days}", String(data.active_days))),
      reviewMetric(ui.switches, String(data.switches), ui.switchSub.replace("{value}", reviewDuration(data.longest_seconds))),
      reviewMetric(ui.peak, data.peak_day ? `${String(data.peak_hour).padStart(2, "0")}:00` : "\u2014", data.peak_day ? reviewWeekdayName(parseLocalDate(data.peak_day).getDay()) : "")
    ].join("");
    const goalReview = summary.goal_review || [];
    const goalBlock = $("#reviewGoalsBlock");
    if (goalBlock) {
      goalBlock.hidden = !goalReview.length;
      if (goalReview.length) {
        $("#reviewGoals").innerHTML = goalReview.map((goal) => {
          const tone2 = goal.exceeded_days > 0 ? " warn" : "";
          const extra = goal.exceeded_days > 0 ? `\u8D85\u51FA ${fmtDuration(goal.overrun_seconds, "compact")}` : "\u5168\u90E8\u8FBE\u6807";
          return `<div class="review-goal-row">
          <span><b>${esc(goalLabel(goal))}</b><small> \xB7 \u6BCF\u65E5\u4E0A\u9650 ${fmtDuration(goal.minutes * 60, "compact")}</small></span>
          <span class="review-goal-days${tone2}">${goal.achieved_days}/${goal.total_days} \u5929\u8FBE\u6807</span>
          <small>\u65E5\u5747 ${fmtDuration(goal.average_seconds, "compact")} \xB7 ${extra}</small>
        </div>`;
        }).join("");
      }
    }
    const categories = summary.categories.filter((row) => row.seconds > 0);
    setText("reviewFocus", `${data.focus_ratio}%`);
    $("#reviewCategories").innerHTML = categories.length ? categories.map((row) => `<div class="review-category">
        <b>${esc(reviewCategoryName(row.key))}</b>
        <span class="review-cat-bar"><i style="width:${Math.max(2, row.percent)}%;--cat-color:${CATEGORY_COLORS[row.key] || CATEGORY_COLORS.other}"></i></span>
        <span>${row.percent}%</span>
      </div>`).join("") : `<div class="review-empty">${esc(ui.noApps)}</div>`;
    $("#reviewApps").innerHTML = summary.apps.length ? summary.apps.slice(0, 6).map((app, index) => {
      const deltaText = app.delta_percent == null ? "" : `${app.delta_percent >= 0 ? "+" : ""}${app.delta_percent}%`;
      return `<div class="review-app-row" data-app="${esc(app.name)}" title="${esc(appNameTitle(app.name))}">
          <span class="rank-index">${pad(index + 1)}</span>
          <span class="review-app-dot" style="--app-color:${colorFor(app.name)}">${appIconMarkup(app)}</span>
          <span class="review-app-name">${esc(displayAppName(app.name))}</span>
          <span class="review-app-time">${reviewDuration(app.seconds)}</span>
          <span class="review-app-pct">${app.percent}%<small class="review-app-change ${app.delta_percent >= 0 ? "up" : "down"}">${esc(deltaText)}</small></span>
        </div>`;
    }).join("") : `<div class="review-empty">${esc(ui.noApps)}</div>`;
    const insights = buildReviewInsights(summary);
    $("#reviewInsights").innerHTML = insights.map((item) => `<div class="review-insight ${item.tone}"><i></i><span>${esc(item.text)}</span></div>`).join("");
    $("#reviewHighlights").value = notes.highlights || "";
    $("#reviewIssues").value = notes.issues || "";
    $("#reviewNext").value = notes.next || "";
    $("#reviewNote").value = notes.notes || "";
    $("#reviewLoading").hidden = true;
    $("#reviewContent").hidden = false;
  }
  function refreshReviewNames() {
    if (!state.reviewData) return;
    $$("#reviewApps .review-app-row").forEach((row) => {
      const name = row.querySelector(".review-app-name");
      if (name && row.dataset.app) name.textContent = displayAppName(row.dataset.app);
    });
  }
  async function loadReview() {
    if (state.reviewLoading) return;
    state.reviewLoading = true;
    const ui = reviewUi();
    if (!state.reviewAnchor) state.reviewAnchor = state.selectedDay;
    $("#reviewLoading").hidden = false;
    $("#reviewContent").hidden = true;
    $("#reviewLoading").textContent = ui.loading;
    try {
      const params2 = new URLSearchParams({ period: state.reviewPeriod, day: state.reviewAnchor });
      const response = await fetch(`/api/summary?${params2}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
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
  function reviewShift(delta) {
    const anchor = parseLocalDate(state.reviewAnchor || state.selectedDay);
    let next;
    if (state.reviewPeriod === "month") {
      next = new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
    } else {
      next = parseLocalDate(addDays(state.selectedDay ? state.reviewAnchor || state.selectedDay : state.today, delta * 7));
    }
    const today = parseLocalDate(state.today);
    const mondayOf = (value) => parseLocalDate(addDays(localISODate(value), -((value.getDay() + 6) % 7)));
    const nextStart = state.reviewPeriod === "month" ? new Date(next.getFullYear(), next.getMonth(), 1) : mondayOf(next);
    const currentStart = state.reviewPeriod === "month" ? new Date(today.getFullYear(), today.getMonth(), 1) : mondayOf(today);
    if (nextStart > currentStart) return;
    state.reviewAnchor = localISODate(next);
    loadReview();
  }
  async function saveReviewNotes() {
    if (!state.reviewData) return;
    const button = $("#reviewSave");
    button.disabled = true;
    try {
      const notes = {
        highlights: $("#reviewHighlights").value,
        issues: $("#reviewIssues").value,
        next: $("#reviewNext").value,
        notes: $("#reviewNote").value
      };
      const result = await postJSON("/api/summary-notes", {
        period: state.reviewPeriod,
        day: state.reviewAnchor || state.selectedDay,
        notes
      });
      if (state.reviewData) state.reviewData.notes = result.notes || notes;
      showToast(reviewUi().saved);
    } catch (error) {
      showToast(reviewUi().saveFailed);
    } finally {
      button.disabled = false;
    }
  }
  function reviewMarkdown(summary) {
    const ui = reviewUi();
    const lang = reviewLang();
    const data = summary.summary;
    const notes = {
      highlights: $("#reviewHighlights").value.trim(),
      issues: $("#reviewIssues").value.trim(),
      next: $("#reviewNext").value.trim(),
      notes: $("#reviewNote").value.trim()
    };
    const prompt = lang === "en" ? "You are my time-review assistant. Based only on the aggregated data below, write a concise period review with: 1) an overview and changes, 2) 2\u20133 highlights, 3) what to improve and concrete next steps. Do not invent data, apps, or events. Reply in English." : lang === "ja" ? "\u3042\u306A\u305F\u306F\u79C1\u306E\u6642\u9593\u30EC\u30D3\u30E5\u30FC\u88DC\u52A9\u3067\u3059\u3002\u4EE5\u4E0B\u306E\u96C6\u8A08\u30C7\u30FC\u30BF\u3060\u3051\u3092\u3082\u3068\u306B\u30011) \u6982\u8981\u3068\u5909\u5316\u30012) \u91CD\u8981\u306A\u30CF\u30A4\u30E9\u30A4\u30C82\u301C3\u70B9\u30013) \u6539\u5584\u70B9\u3068\u6B21\u306E\u5177\u4F53\u7684\u306A\u884C\u52D5\u3001\u3092\u542B\u3080\u7C21\u6F54\u306A\u671F\u9593\u30EC\u30D3\u30E5\u30FC\u3092\u66F8\u3044\u3066\u304F\u3060\u3055\u3044\u3002\u30C7\u30FC\u30BF\u306B\u306A\u3044\u30A2\u30D7\u30EA\u3084\u51FA\u6765\u4E8B\u3092\u634F\u9020\u3057\u306A\u3044\u3067\u304F\u3060\u3055\u3044\u3002\u65E5\u672C\u8A9E\u3067\u56DE\u7B54\u3057\u3066\u304F\u3060\u3055\u3044\u3002" : "\u4F60\u662F\u6211\u7684\u65F6\u95F4\u4F7F\u7528\u590D\u76D8\u52A9\u624B\u3002\u8BF7\u53EA\u6839\u636E\u4E0B\u9762\u7684\u805A\u5408\u6570\u636E\uFF0C\u5199\u4E00\u4EFD\u7B80\u6D01\u7684\u9636\u6BB5\u603B\u7ED3\uFF0C\u5305\u542B\uFF1A1\uFF09\u672C\u671F\u6982\u51B5\u4E0E\u53D8\u5316\uFF1B2\uFF092\u20133 \u4E2A\u6700\u503C\u5F97\u5173\u6CE8\u7684\u4EAE\u70B9\uFF1B3\uFF09\u53EF\u4EE5\u6539\u8FDB\u7684\u5730\u65B9\u548C\u5177\u4F53\u7684\u4E0B\u4E00\u6B65\u5EFA\u8BAE\u3002\u4E0D\u8981\u7F16\u9020\u6570\u636E\u3001\u5E94\u7528\u6216\u4E8B\u4EF6\u3002\u7528\u4E2D\u6587\u56DE\u7B54\u3002";
    const lines = [];
    lines.push(`# ${ui.notes} \xB7 ${ui.total}`);
    lines.push("");
    lines.push(prompt);
    lines.push("");
    lines.push(`## ${ui.total}`);
    lines.push(`- Period: ${summary.start_day} \u2013 ${addDays(summary.end_day, -1)} (${reviewRangeText(summary)})`);
    lines.push(`- ${ui.total}: ${reviewDuration(data.active_seconds)}`);
    lines.push(`- ${ui.average}: ${reviewDuration(data.daily_average_seconds)}`);
    lines.push(`- ${ui.focus}: ${data.focus_ratio}%`);
    lines.push(`- ${ui.appCount}: ${data.app_count}`);
    lines.push(`- ${ui.switches}: ${data.switches}`);
    lines.push(`- ${ui.longest}: ${reviewDuration(data.longest_seconds)}`);
    lines.push(`- ${ui.peak}: ${data.peak_day ? `${String(data.peak_hour).padStart(2, "0")}:00` : "\u2014"}`);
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
    lines.push("## " + (lang === "en" ? "Daily usage" : lang === "ja" ? "\u65E5\u5225\u4F7F\u7528\u6642\u9593" : "\u6BCF\u65E5\u4F7F\u7528"));
    summary.daily.forEach((day) => {
      const dayName = reviewWeekdayName(day.weekday);
      lines.push(`- ${day.date} ${dayName}: ${reviewDuration(day.active_seconds)}${day.top_app ? ` \xB7 ${displayAppName(day.top_app)}` : ""}`);
    });
    lines.push("");
    lines.push(`## ${ui.notes}`);
    if (notes.highlights) lines.push(`### ${ui.highlights}
${notes.highlights}`);
    if (notes.issues) lines.push(`### ${ui.issues}
${notes.issues}`);
    if (notes.next) lines.push(`### ${ui.next}
${notes.next}`);
    if (notes.notes) lines.push(`### ${ui.freeNotes}
${notes.notes}`);
    return lines.join("\n");
  }
  function downloadReviewText(filename, content) {
    const blob = new Blob(["\uFEFF" + content], { type: "text/markdown;charset=utf-8" });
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
  async function exportReviewAI() {
    if (!state.reviewData) return;
    const summary = state.reviewData;
    const content = reviewMarkdown(summary);
    const filename = `nookhour-ai-${state.reviewPeriod}-${summary.start_day}.md`;
    if (typeof window.showSaveFilePicker === "function") {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: "Markdown", accept: { "text/markdown": [".md"] } }]
        });
        const writable = await handle.createWritable();
        await writable.write("\uFEFF" + content);
        await writable.close();
        showToast(reviewUi().savedTo.replace("{path}", handle.name));
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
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
    }
    downloadReviewText(filename, content);
  }

  // src/boot.js
  var MOTION_QUERY = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function motionAllowed(kind) {
    if (LOW_MEMORY_START || state.data?.settings?.low_memory_mode) return false;
    const settings = state.data?.settings || {};
    const followSystem = settings.motion_follow_system !== false;
    if (followSystem && MOTION_QUERY?.matches) return false;
    if (kind === "entrance" && settings.motion_entrance === false) return false;
    if (kind === "boot" && settings.motion_boot === false) return false;
    if (kind === "charts" && settings.motion_charts === false) return false;
    return true;
  }
  function applyMotionPreferences() {
    const settings = state.data?.settings || {};
    const systemReduce = Boolean(settings.motion_follow_system !== false && MOTION_QUERY?.matches);
    document.body.classList.toggle("motion-reduced", systemReduce);
    document.body.classList.toggle("motion-no-entrance", systemReduce || settings.motion_entrance === false);
    document.body.classList.toggle("motion-no-boot", systemReduce || settings.motion_boot === false);
    document.body.classList.toggle("motion-no-charts", systemReduce || settings.motion_charts === false);
  }
  function applyLowMemoryMode(enabled) {
    document.body.classList.toggle("low-memory", LOW_MEMORY_START || Boolean(enabled));
  }
  function applyNightPanelTone(value) {
    const parsed = Number(value);
    const tone = Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : 50;
    const panel = 22 + Math.round(tone * 0.32);
    const soft = Math.min(84, panel + 16);
    const deep = Math.max(12, panel - 10);
    const track = Math.min(76, panel + 10);
    const alpha = Math.pow(tone / 100, 0.6);
    const root = document.documentElement;
    root.style.setProperty("--night-panel-rgb", `${panel}, ${panel}, ${panel}`);
    root.style.setProperty("--night-panel-soft-rgb", `${soft}, ${soft}, ${soft}`);
    root.style.setProperty("--night-panel-deep-rgb", `${deep}, ${deep}, ${deep}`);
    root.style.setProperty("--night-panel-track-rgb", `${track}, ${track}, ${track}`);
    root.style.setProperty("--night-panel-alpha", alpha.toFixed(3));
    document.body.classList.toggle("night-panel-clear", tone === 0);
    const output = $("#nightPanelToneValue");
    if (output) output.textContent = String(tone);
  }
  var entranceTimer = null;
  function playEntrance() {
    const body = document.body;
    clearTimeout(entranceTimer);
    body.classList.remove("ui-enter");
    if (!motionAllowed("entrance")) {
      body.classList.remove("ui-booting");
      return;
    }
    const side = $$(".sidebar .brand, .side-nav .nav-item, .sidebar .side-rule, .sidebar .sidebar-foot");
    const main = $$(".main .hero-card, .main .now-card, .main .card");
    side.forEach((node, index) => node.style.setProperty("--enter-i", index));
    main.forEach((node, index) => node.style.setProperty("--enter-i", index));
    void body.offsetWidth;
    body.classList.add("ui-enter");
    body.classList.remove("ui-booting");
    entranceTimer = setTimeout(() => body.classList.remove("ui-enter"), 2800);
  }
  window.playEntrance = playEntrance;
  async function finishBootSequence() {
    const screen = $("#bootScreen");
    if (!screen || !screen.classList.contains("is-visible")) {
      document.body.classList.remove("ui-booting");
      return;
    }
    if (screen.dataset.finishing === "1") return;
    screen.dataset.finishing = "1";
    clearTimeout(state.bootTimer);
    clearTimeout(state.bootPreludeTimer);
    document.documentElement.classList.remove("boot-pending");
    screen.classList.remove("boot-pre");
    clearHgTypewriter();
    const video = $("#bootCustomVideo");
    if (video) video.pause();
    if (!state.initialDataLoaded) {
      state.initialDataLoaded = true;
      try {
        await load();
      } catch (error) {
      }
    }
    screen.classList.add("is-leaving");
    playEntrance();
    state.bootClearTimer = setTimeout(() => {
      screen.classList.remove("is-visible", "is-leaving");
      document.body.classList.remove("boot-lock", "ui-booting");
      screen.dataset.finishing = "0";
      if (state.bootTemplate) screen.innerHTML = "";
      const secondary = () => {
        loadReview();
        loadCalendar(state.calendarYear);
      };
      if (window.requestIdleCallback) {
        window.requestIdleCallback(secondary, { timeout: 1800 });
      } else {
        setTimeout(secondary, 220);
      }
    }, 620);
  }
  function setBootQuote() {
    const lang = window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
    const pool = BOOT_QUOTES[lang] || BOOT_QUOTES.zh;
    if (!pool.length) return;
    let index = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && index === state.bootQuoteIndex) index = (index + 1) % pool.length;
    state.bootQuoteIndex = index;
    const quote = pool[index];
    setText("bootQuoteText", quote.text);
    setText("bootQuoteAuthor", `\u2014 ${quote.author}`);
  }
  function clearHgTypewriter() {
    if (state.hgTypeTimers) {
      state.hgTypeTimers.forEach((timer) => clearTimeout(timer));
    }
    state.hgTypeTimers = [];
    if (state.hgTypeStart) {
      clearTimeout(state.hgTypeStart);
      state.hgTypeStart = null;
    }
    $$("#hgTerminal .hg-terminal-line").forEach((line) => line.classList.remove("is-active"));
  }
  function startHgTypewriter() {
    const box = $("#hgTerminal");
    if (!box) return;
    const lines = [...box.querySelectorAll(".hg-terminal-line")];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    state.hgTypeTimers = [];
    let at = 0;
    lines.forEach((line) => {
      const span = line.querySelector("span");
      const text = line.dataset.text || "";
      if (span) span.textContent = "";
      line.classList.remove("is-active", "is-done");
      if (reduced) {
        if (span) span.textContent = text;
        line.classList.add("is-done");
        return;
      }
      const start = at;
      state.hgTypeTimers.push(setTimeout(() => line.classList.add("is-active"), start));
      [...text].forEach((char, index) => {
        state.hgTypeTimers.push(setTimeout(() => {
          if (span) span.textContent += char;
        }, start + index * 9));
      });
      const end = start + text.length * 9;
      state.hgTypeTimers.push(setTimeout(() => {
        line.classList.remove("is-active");
        line.classList.add("is-done");
      }, end + 40));
      at = end + 60;
    });
  }
  function bootStylePref(override) {
    const valid = ["classic", "hypergryph", "custom"];
    if (valid.includes(override)) return override;
    const url = params.get("boot_style");
    if (valid.includes(url)) return url;
    try {
      const saved = localStorage.getItem("timenook.boot_style");
      return valid.includes(saved) ? saved : "classic";
    } catch (error) {
      return "classic";
    }
  }
  function customBootInfo() {
    const media = state.data?.boot_media;
    if (media && media.url) return media;
    if (params.get("boot_media") === "1") {
      const version = params.get("boot_media_ver") || "";
      return {
        url: `/api/boot-media${version ? `?v=${version}` : ""}`,
        kind: params.get("boot_kind") === "video" ? "video" : "image",
        name: ""
      };
    }
    try {
      const url = localStorage.getItem("timenook.boot_custom_url");
      if (url) {
        return {
          url,
          kind: localStorage.getItem("timenook.boot_custom_kind") || "image",
          name: localStorage.getItem("timenook.boot_custom_name") || ""
        };
      }
    } catch (error) {
    }
    return { url: null, kind: null, name: "" };
  }
  function rememberCustomBoot(media) {
    try {
      if (media && media.url) {
        localStorage.setItem("timenook.boot_custom_url", media.url);
        localStorage.setItem("timenook.boot_custom_kind", media.kind || "image");
        localStorage.setItem("timenook.boot_custom_name", media.name || "");
      } else {
        localStorage.removeItem("timenook.boot_custom_url");
        localStorage.removeItem("timenook.boot_custom_kind");
        localStorage.removeItem("timenook.boot_custom_name");
      }
    } catch (error) {
    }
  }
  function rememberCustomSound(media) {
    try {
      if (media && media.url) {
        localStorage.setItem("timenook.boot_sound_url", media.url);
        localStorage.setItem("timenook.boot_sound_name", media.name || "");
      } else {
        localStorage.removeItem("timenook.boot_sound_url");
        localStorage.removeItem("timenook.boot_sound_name");
      }
    } catch (error) {
    }
  }
  function customSoundInfo() {
    const media = state.data?.boot_sound_media;
    if (media && media.url) return media;
    try {
      const url = localStorage.getItem("timenook.boot_sound_url");
      if (url) {
        return { url, name: localStorage.getItem("timenook.boot_sound_name") || "" };
      }
    } catch (error) {
    }
    return { url: null, name: "" };
  }
  function syncBootSoundControls() {
    const media = customSoundInfo();
    const name = $("#bootCustomSoundName");
    if (name) name.textContent = media.name ? `\u5F53\u524D\u97F3\u6548\uFF1A${media.name}` : "\u5C1A\u672A\u9009\u62E9\u97F3\u6548";
    const remove = $("#bootCustomSoundRemove");
    if (remove) remove.hidden = !media.url;
  }
  function resetCustomBoot() {
    const image = $("#bootCustomImage");
    const video = $("#bootCustomVideo");
    if (image) {
      image.hidden = true;
      image.removeAttribute("src");
    }
    if (video) {
      video.hidden = true;
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  }
  function hydrateCustomBoot(media) {
    const image = $("#bootCustomImage");
    const video = $("#bootCustomVideo");
    if (!image || !video || !media?.url) return;
    if (media.kind === "video") {
      image.hidden = true;
      image.removeAttribute("src");
      video.hidden = false;
      video.src = media.url;
      video.currentTime = 0;
      const promise = video.play();
      if (promise && promise.catch) promise.catch(() => {
      });
    } else {
      video.hidden = true;
      video.pause();
      video.removeAttribute("src");
      video.load();
      image.hidden = false;
      image.src = media.url;
    }
  }
  function syncCustomBootControls() {
    const row = $("#bootCustomRow");
    if (!row) return;
    const style = $("#bootStyleSelect")?.value;
    row.hidden = style !== "custom";
    const media = customBootInfo();
    const name = $("#bootCustomName");
    if (name) name.textContent = media.name ? `\u5F53\u524D\u6587\u4EF6\uFF1A${media.name}` : "\u5C1A\u672A\u9009\u62E9\u6587\u4EF6";
    const remove = $("#bootCustomRemove");
    if (remove) remove.hidden = !media.url;
  }
  function slowBootAnimations(screen) {
    requestAnimationFrame(() => {
      try {
        screen.getAnimations({ subtree: true }).forEach((animation) => {
          animation.updatePlaybackRate(0.78);
        });
      } catch (error) {
      }
    });
  }
  function playBootSequence(style) {
    const screen = $("#bootScreen");
    if (!screen) return;
    if (LOW_MEMORY_START || state.data?.settings?.low_memory_mode) {
      clearTimeout(state.bootTimer);
      clearTimeout(state.bootPreludeTimer);
      clearTimeout(state.bootClearTimer);
      screen.classList.remove("is-visible", "is-leaving", "boot-pre");
      document.documentElement.classList.remove("boot-pending");
      document.body.classList.remove("ui-booting");
      return;
    }
    if (!state.bootTemplate) state.bootTemplate = screen.innerHTML;
    if (!screen.querySelector(".boot-core")) screen.innerHTML = state.bootTemplate;
    clearTimeout(state.bootTimer);
    clearTimeout(state.bootPreludeTimer);
    clearTimeout(state.bootClearTimer);
    screen.dataset.finishing = "0";
    screen.classList.remove("is-visible", "is-leaving", "boot-pre");
    let chosen = bootStylePref(style);
    const custom = customBootInfo();
    if (chosen === "custom" && !custom.url) chosen = "classic";
    screen.classList.toggle("mode-hg", chosen === "hypergryph");
    screen.classList.toggle("mode-custom", chosen === "custom");
    if (chosen === "custom") hydrateCustomBoot(custom);
    else resetCustomBoot();
    clearHgTypewriter();
    if (chosen === "hypergryph") {
      state.hgTypeStart = setTimeout(startHgTypewriter, 700);
    }
    void screen.offsetWidth;
    screen.classList.add("is-visible", "boot-pre");
    document.documentElement.classList.remove("boot-pending");
    document.body.classList.add("boot-lock", "ui-booting");
    const reduced = !motionAllowed("boot");
    const duration = reduced ? 1100 : chosen === "custom" ? 7e3 : 4200;
    setBootQuote();
    document.documentElement.classList.remove("boot-pending");
    if (!reduced) slowBootAnimations(screen);
    state.bootPreludeTimer = setTimeout(() => screen.classList.remove("boot-pre"), 220);
    state.bootTimer = setTimeout(finishBootSequence, duration);
    if (!screen.dataset.bound) {
      screen.dataset.bound = "1";
      screen.addEventListener("click", finishBootSequence);
      document.addEventListener("keydown", (event) => {
        if (screen.classList.contains("is-visible")) {
          if (!["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)) finishBootSequence();
        }
      });
    }
  }
  window.playBootSequence = playBootSequence;

  // src/api.js
  var POST_HEADERS = { "Content-Type": "application/json", "X-Timenook": API_TOKEN };
  async function undoLastEdit() {
    const token = state.undoToken;
    state.undoToken = "";
    try {
      const result = await postJSON("/api/undo", token ? { token } : {});
      state.undoToken = result.next_token || "";
      await load();
      await loadCalendar(state.calendarYear);
      const suffix = result.remaining ? `\uFF0C\u8FD8\u53EF\u64A4\u9500 ${result.remaining} \u6B65` : "";
      showToast(`\u5DF2\u64A4\u9500\u4E0A\u4E00\u6B21\u7F16\u8F91${suffix}`);
    } catch (error) {
      showToast(describeError(error, "\u64A4\u9500\u5931\u8D25\uFF0C\u6CA1\u6709\u53EF\u64A4\u9500\u7684\u64CD\u4F5C"));
    }
  }
  function rememberUndo(token) {
    if (!token) return "";
    state.undoToken = token;
    return token;
  }
  async function load({ silent = false } = {}) {
    if (state.loading || state.dead) return;
    state.loading = true;
    if (!silent) {
      $("#refreshBtn").classList.add("spinning");
    }
    const scrolls = {
      rank: $("#rankList").scrollTop,
      recent: $("#recentList").scrollTop
    };
    try {
      const params2 = new URLSearchParams({ period: state.period, day: state.selectedDay });
      const response = await fetch(`/api/dashboard?${params2}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data || !data.summary) throw new Error("bad payload");
      const serverLanguage = data.settings?.language || "zh";
      if (window.I18N && I18N.current() !== serverLanguage) {
        localStorage.setItem("timenook.lang", serverLanguage);
        location.reload();
        return;
      }
      state.data = data;
      state.today = data.today || state.today;
      document.documentElement.classList.toggle("desktop-shell", Boolean(data.desktop_shell));
      if (!$("#settingsModal") || $("#settingsModal").hidden) {
        state.goals = normalizeGoals(data.settings?.goals);
      }
      if (["classic", "hypergryph", "custom"].includes(data.settings?.boot_style)) {
        try {
          localStorage.setItem("timenook.boot_style", data.settings.boot_style);
        } catch (error) {
        }
      }
      rememberCustomBoot(data.boot_media);
      rememberCustomSound(data.boot_sound_media);
      applyMotionPreferences();
      applyLowMemoryMode(data.settings?.low_memory_mode === true);
      applyNightPanelTone(data.settings?.night_panel_tone);
      if (data.autostart?.stale) repairAutostart();
      const appNamesSignature = JSON.stringify(data.settings?.app_names || {});
      if (state.calendarData && appNamesSignature !== state.calendarNamesSignature) {
        renderCalendar(state.calendarData);
      }
      refreshReviewNames();
      applyFontScale(data.settings?.font_scale ?? 100);
      applyFontGroupScales(data.settings || {});
      if (!$("#timelineDate").dataset.touched) {
      }
      render();
      if (window.I18N) I18N.apply();
      $("#errorBanner").hidden = true;
      requestAnimationFrame(() => {
        $("#rankList").scrollTop = scrolls.rank;
        $("#recentList").scrollTop = scrolls.recent;
      });
    } catch (error) {
      if (!silent) {
        $("#errorBanner").hidden = false;
      }
    } finally {
      state.loading = false;
      $("#refreshBtn").classList.remove("spinning");
    }
  }
  async function postJSON(url, payload) {
    const response = await fetch(url, {
      method: "POST",
      headers: POST_HEADERS,
      body: JSON.stringify(payload || {})
    });
    if (!response.ok) {
      let detail = null;
      try {
        detail = await response.json();
      } catch (error) {
      }
      const failure = new Error(detail?.error || `HTTP ${response.status}`);
      failure.status = response.status;
      failure.code = detail?.code || "";
      throw failure;
    }
    return response.json();
  }
  var ERROR_TEXT = {
    file_too_large: "\u6587\u4EF6\u592A\u5927\uFF0C\u8BF7\u9009\u62E9\u66F4\u5C0F\u7684\u6587\u4EF6",
    invalid_format: "\u6587\u4EF6\u683C\u5F0F\u4E0D\u6B63\u786E\uFF0C\u8BF7\u68C0\u67E5\u540E\u91CD\u8BD5",
    permission_denied: "\u6CA1\u6709\u5199\u5165\u6743\u9650\uFF0C\u8BF7\u6362\u4E00\u4E2A\u4FDD\u5B58\u4F4D\u7F6E",
    disk_full: "\u78C1\u76D8\u7A7A\u95F4\u4E0D\u8DB3\uFF0C\u8BF7\u6E05\u7406\u540E\u91CD\u8BD5",
    not_found: "\u627E\u4E0D\u5230\u6587\u4EF6\u6216\u76EE\u5F55"
  };
  function describeError(error, fallback) {
    if (error?.code && ERROR_TEXT[error.code]) return ERROR_TEXT[error.code];
    if (error?.status === 413) return "\u6587\u4EF6\u592A\u5927\uFF0C\u8BF7\u9009\u62E9\u66F4\u5C0F\u7684\u6587\u4EF6";
    if (error?.status === 403) return "\u6CA1\u6709\u6743\u9650\u6267\u884C\u8FD9\u4E2A\u64CD\u4F5C";
    if (error?.status === 410) return "\u6CA1\u6709\u53EF\u64A4\u9500\u7684\u64CD\u4F5C";
    if (error?.message && !/^HTTP \d+$/.test(error.message) && error.message.length < 120) {
      return error.message;
    }
    return fallback;
  }
  function setButtonBusy(button, busy, label = "\u5904\u7406\u4E2D\u2026") {
    if (!button) return;
    if (busy) {
      if (button.dataset.busy === "1") return;
      button.dataset.busy = "1";
      button.dataset.idleHtml = button.innerHTML;
      button.disabled = true;
      button.classList.add("is-busy");
      button.textContent = label;
    } else {
      delete button.dataset.busy;
      button.disabled = false;
      button.classList.remove("is-busy");
      if (button.dataset.idleHtml) {
        button.innerHTML = button.dataset.idleHtml;
        delete button.dataset.idleHtml;
      }
    }
  }

  // src/actions.js
  async function toggleTracking() {
    const live = state.data?.live || {};
    const shouldResume = state.dead ? false : live.status === "paused";
    const button = $("#pauseBtn");
    button.disabled = true;
    try {
      await postJSON("/api/track", { action: shouldResume ? "resume" : "pause" });
      await load({ silent: true });
      showToast(shouldResume ? "\u5DF2\u7EE7\u7EED\u8BB0\u5F55" : "\u8BB0\u5F55\u5DF2\u6682\u505C");
    } catch (error) {
      showToast("\u64CD\u4F5C\u6CA1\u6709\u6210\u529F\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
    } finally {
      button.disabled = false;
    }
  }
  function changePeriod(period) {
    if (state.period === period) return;
    state.period = period;
    localStorage.setItem("timetrace.period", period);
    load();
  }
  async function pauseFor(minutes) {
    try {
      await postJSON("/api/track", { action: "pause_for", minutes });
      await load({ silent: true });
      showToast(`\u5DF2\u6682\u505C\u8BB0\u5F55 ${minutes} \u5206\u949F`);
    } catch (error) {
      showToast("\u6682\u505C\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
    }
  }

  // src/appdetail.js
  function normalizeHexColor(value) {
    let text = String(value || "").trim();
    if (!text) return null;
    if (!text.startsWith("#")) text = `#${text}`;
    return /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : null;
  }
  function hexToRgb(hex) {
    const value = normalizeHexColor(hex) || "#4f7666";
    return {
      r: parseInt(value.slice(1, 3), 16),
      g: parseInt(value.slice(3, 5), 16),
      b: parseInt(value.slice(5, 7), 16)
    };
  }
  function rgbToHex(r, g, b) {
    const part = (value) => Math.max(0, Math.min(255, Number(value) || 0)).toString(16).padStart(2, "0");
    return `#${part(r)}${part(g)}${part(b)}`.toLowerCase();
  }
  function markSelectedSwatch(hex) {
    $$("#colorSwatches .color-swatch").forEach((swatch) => {
      swatch.classList.toggle("selected", swatch.dataset.color.toLowerCase() === hex.toLowerCase());
    });
  }
  function setCustomColorValue(hex, updateHex = true) {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return;
    const rgb = hexToRgb(normalized);
    $("#colorR").value = String(rgb.r);
    $("#colorG").value = String(rgb.g);
    $("#colorB").value = String(rgb.b);
    setText("colorRValue", rgb.r);
    setText("colorGValue", rgb.g);
    setText("colorBValue", rgb.b);
    $("#colorCustomPreview").style.background = normalized;
    if (updateHex) $("#colorHex").value = normalized;
    markSelectedSwatch(normalized);
  }
  function customColorFromSliders() {
    const hex = rgbToHex($("#colorR").value, $("#colorG").value, $("#colorB").value);
    setCustomColorValue(hex);
    return hex;
  }
  function applyCustomColor() {
    const app = state.appColorTarget;
    if (!app) return;
    const hex = normalizeHexColor($("#colorHex").value);
    if (!hex) {
      showToast("\u8BF7\u8F93\u5165 #RRGGBB \u683C\u5F0F\u7684\u989C\u8272");
      return;
    }
    closeColorPopover();
    saveAppColor(app, hex);
  }
  function closeColorPopover() {
    const popover = $("#colorPopover");
    if (!popover) return;
    popover.hidden = true;
    state.appColorTarget = null;
  }
  function openAppColorPopover(app, anchor) {
    const popover = $("#colorPopover");
    if (!popover || !anchor) return;
    state.appColorTarget = app;
    setText("colorPopoverName", displayAppName(app));
    const icon = $("#colorPopoverIcon");
    const color = colorFor(app);
    icon.innerHTML = appIconMarkup(app);
    icon.style.setProperty("--app-color", color);
    syncColorIconStyle(app);
    const current = color.toLowerCase();
    $("#colorSwatches").innerHTML = APP_PALETTE.map(([hex, name]) => `
    <button class="color-swatch${hex.toLowerCase() === current ? " selected" : ""}"
      type="button" data-color="${hex}" style="--swatch:${hex}"
      title="${name}" aria-label="${name}"></button>`).join("");
    setCustomColorValue(current);
    popover.hidden = false;
    popover.style.visibility = "hidden";
    const rect = anchor.getBoundingClientRect();
    const size = popover.getBoundingClientRect();
    let left = rect.left - size.width - 12;
    let placement = "left";
    if (left < 8) {
      left = rect.right + 12;
      placement = "right";
    }
    left = Math.max(8, Math.min(window.innerWidth - size.width - 8, left));
    let top = rect.top + rect.height / 2 - size.height / 2;
    top = Math.max(8, Math.min(window.innerHeight - size.height - 8, top));
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
    popover.classList.toggle("placement-left", placement === "left");
    popover.classList.toggle("placement-right", placement === "right");
    const arrowTop = Math.max(14, Math.min(size.height - 14, rect.top + rect.height / 2 - top));
    $("#colorPopoverArrow").style.top = `${arrowTop}px`;
    popover.style.visibility = "visible";
  }
  function openRenameApp(app, appId = "") {
    const original = String(app || "").trim();
    if (!original) return;
    state.renameApp = original;
    state.renameAppId = String(appId || "");
    const existing = state.data?.settings?.app_display_names?.[state.renameAppId] || state.data?.settings?.app_names?.[original] || "";
    const input = $("#renameInput");
    input.value = existing;
    input.placeholder = original;
    $("#renameOriginal").textContent = `\u539F\u59CB\u8BC6\u522B\u540D\uFF1A${original}`;
    $("#renameModal").hidden = false;
    document.body.classList.add("modal-open");
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  }
  function closeRenameApp() {
    const modal = $("#renameModal");
    if (modal) modal.hidden = true;
    state.renameApp = "";
    if (!anyModalOpen()) document.body.classList.remove("modal-open");
  }
  async function saveAppName() {
    const app = state.renameApp;
    if (!app) return;
    const input = $("#renameInput");
    const name = input.value.trim().slice(0, 60);
    const button = $("#renameSave");
    button.disabled = true;
    try {
      const result = await postJSON("/api/app-name", {
        app,
        app_id: state.renameAppId || "",
        name
      });
      if (state.data?.settings) {
        state.data.settings.app_names = result.app_names || {};
        if (result.app_display_names) {
          state.data.settings.app_display_names = result.app_display_names;
        }
      }
      state.appUsageLoaded = false;
      closeRenameApp();
      await load({ silent: true });
      showToast(name ? `\u5DF2\u91CD\u547D\u540D\u4E3A\u300C${displayAppName(app)}\u300D` : "\u5DF2\u6062\u590D\u539F\u59CB\u540D\u79F0");
    } catch (error) {
      console.error("rename app failed", error);
      showToast("\u540D\u79F0\u4FDD\u5B58\u5931\u8D25");
    } finally {
      button.disabled = false;
    }
  }
  var appDayRequest = 0;
  function closeAppDayDetail() {
    appDayRequest += 1;
    $("#appDayModal").hidden = true;
    document.body.classList.remove("modal-open");
  }
  async function openAppDayDetail(date, app) {
    const request = ++appDayRequest;
    const modal = $("#appDayModal");
    const periods = $("#appDayPeriods");
    setText("appDayTitle", displayAppName(app));
    setText("appDayMeta", `${fmtDayLong(date)} \xB7 \u6B63\u5728\u8BFB\u53D6\u2026`);
    const icon = $("#appDayIcon");
    icon.innerHTML = appIconMarkup(app);
    icon.style.setProperty("--app-color", colorFor(app));
    periods.innerHTML = '<div class="app-day-loading">\u6B63\u5728\u6574\u7406\u8FD9\u4E00\u5929\u7684\u4F7F\u7528\u65F6\u6BB5\u2026</div>';
    modal.hidden = false;
    document.body.classList.add("modal-open");
    try {
      const params2 = new URLSearchParams({ date, app });
      const response = await fetch(`/api/app-day?${params2}`, { cache: "no-store", headers: { "X-Timenook": API_TOKEN } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (request !== appDayRequest) return;
      setText("appDayMeta", `${fmtDayLong(date)} \xB7 \u5171 ${fmtDuration(data.total_seconds)} \xB7 ${data.periods.length} \u4E2A\u65F6\u6BB5`);
      const rows = (data.periods || []).map((period) => {
        const precise = Number(period.seconds) < 120;
        const range = precise ? `${fmtClockPrecise(period.start)} \u2013 ${fmtClockPrecise(period.end)}` : `${fmtClock(period.start)} \u2013 ${fmtClock(period.end)}`;
        return `<div class="app-day-period">
        <span class="app-day-range">${range}</span>
        <span class="app-day-duration">${fmtDuration(period.seconds, "compact")}</span>
      </div>`;
      }).join("");
      const hint = data.raw_segments > (data.periods || []).length ? '<p class="app-day-hint">\u76F8\u90BB\u7247\u6BB5\u5DF2\u5408\u5E76\u5C55\u793A\uFF0C\u65F6\u957F\u4E3A\u5B9E\u9645\u4F7F\u7528\u7D2F\u8BA1\u3002</p>' : "";
      periods.innerHTML = rows ? `${hint}<div class="app-day-periods-wrap">${rows}</div>` : '<div class="app-day-empty">\u8FD9\u4E00\u5929\u6CA1\u6709\u627E\u5230\u8BE5\u5E94\u7528\u7684\u4F7F\u7528\u8BB0\u5F55</div>';
    } catch (error) {
      if (request !== appDayRequest) return;
      periods.innerHTML = '<div class="app-day-empty">\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5</div>';
      setText("appDayMeta", fmtDayLong(date));
    }
  }
  var DELETE_APP_COPY = {
    zh: {
      week: "\u672C\u5468",
      day: "\u4ECA\u5929",
      title: "\u5220\u9664\u5E94\u7528\u8BB0\u5F55",
      action: "\u5220\u9664",
      confirm: "\u786E\u5B9A\u5220\u9664\u300C{app}\u300D\u5728{scope}\u7684\u5168\u90E8\u4F7F\u7528\u8BB0\u5F55\u5417\uFF1F\u6B64\u64CD\u4F5C\u65E0\u6CD5\u64A4\u9500\u3002",
      done: "\u5DF2\u5220\u9664\u300C{app}\u300D\u5728{scope}\u7684\u8BB0\u5F55",
      failed: "\u5220\u9664\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u518D\u8BD5"
    },
    en: {
      week: "this week",
      day: "today",
      title: "Delete app records",
      action: "Delete",
      confirm: `Delete all usage records for "{app}" {scope}? This can't be undone.`,
      done: "Deleted {app} records for {scope}",
      failed: "Couldn't delete the records. Please try again."
    },
    ja: {
      week: "\u4ECA\u9031",
      day: "\u4ECA\u65E5",
      title: "\u30A2\u30D7\u30EA\u8A18\u9332\u3092\u524A\u9664",
      action: "\u524A\u9664",
      confirm: "\u300C{app}\u300D\u306E{scope}\u306E\u4F7F\u7528\u8A18\u9332\u3092\u3059\u3079\u3066\u524A\u9664\u3057\u307E\u3059\u304B\uFF1F\u5143\u306B\u623B\u305B\u307E\u305B\u3093\u3002",
      done: "\u300C{app}\u300D\u306E{scope}\u306E\u8A18\u9332\u3092\u524A\u9664\u3057\u307E\u3057\u305F",
      failed: "\u524A\u9664\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002"
    }
  };
  async function deleteAppUsage(app) {
    if (!app) return;
    const lang = window.I18N?.current?.() === "en" ? "en" : window.I18N?.current?.() === "ja" ? "ja" : "zh";
    const copy = DELETE_APP_COPY[lang];
    const scope = state.period === "week" ? copy.week : copy.day;
    const message = copy.confirm.replace("{app}", displayAppName(app)).replace("{scope}", scope);
    const confirmed = await askConfirm({
      title: copy.title,
      message,
      confirmText: copy.action
    });
    if (!confirmed) return;
    try {
      const result = await postJSON("/api/delete-app-usage", {
        app,
        period: state.period,
        day: state.selectedDay
      });
      showToast(copy.done.replace("{app}", displayAppName(app)).replace("{scope}", scope));
      state.monthlyLoaded = false;
      await load({ silent: true });
      loadCalendar(state.calendarYear);
      loadReview();
    } catch (error) {
      showToast(copy.failed);
    }
  }
  function syncColorIconStyle(app) {
    const override = state.data?.settings?.app_icon_styles?.[app];
    const active = override === "simple" || override === "native" || override === "custom" ? override : "auto";
    $$("#colorIconStyle [data-icon-style]").forEach((button) => {
      button.classList.toggle("active", button.dataset.iconStyle === active);
    });
  }
  async function saveAppIconStyle(app, style) {
    try {
      const result = await postJSON("/api/app-icon-style", {
        app,
        style: style === "auto" ? "" : style
      });
      if (state.data) {
        state.data.settings.app_icon_styles = result.app_icon_styles || {};
      }
      syncColorIconStyle(app);
      refreshAppIconSurfaces(app);
    } catch (error) {
      showToast("\u56FE\u6807\u6837\u5F0F\u4FDD\u5B58\u5931\u8D25");
    }
  }
  function refreshAppIconSurfaces(app) {
    const header = $("#colorPopoverIcon");
    if (header) header.innerHTML = appIconMarkup(app);
    $$(".rank-color-button").forEach((button) => {
      if (button.dataset.colorApp === app) button.innerHTML = appIconMarkup(app);
    });
  }
  async function uploadCustomIcon(app, file) {
    if (!app || !file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("\u56FE\u7247\u592A\u5927\u4E86\uFF0C\u8BF7\u9009\u62E9 5MB \u4EE5\u5185\u7684\u56FE\u7247");
      return;
    }
    try {
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error || new Error("read failed"));
        reader.readAsDataURL(file);
      });
      const result = await postJSON("/api/app-custom-icon", { app, image });
      if (state.data) state.data.settings.app_icon_styles = result.app_icon_styles || {};
      syncColorIconStyle(app);
      refreshAppIconSurfaces(app);
      showToast("\u81EA\u5B9A\u4E49\u56FE\u6807\u5DF2\u66F4\u65B0");
    } catch (error) {
      showToast("\u81EA\u5B9A\u4E49\u56FE\u6807\u4FDD\u5B58\u5931\u8D25");
    }
  }
  async function saveAppColor(app, color) {
    try {
      const result = await postJSON("/api/app-color", { app, color });
      if (state.data) state.data.settings.app_colors = result.app_colors;
      await load({ silent: true });
      showToast(color ? `\u5DF2\u66F4\u65B0\u300C${displayAppName(app)}\u300D\u7684\u989C\u8272` : `\u5DF2\u6062\u590D\u300C${displayAppName(app)}\u300D\u7684\u9ED8\u8BA4\u989C\u8272`);
    } catch (error) {
      showToast("\u5E94\u7528\u989C\u8272\u4FDD\u5B58\u5931\u8D25");
    }
  }

  // src/appmerge.js
  var usageRows = [];
  var selected = /* @__PURE__ */ new Set();
  var PAGE_SIZE = 8;
  var EXPAND_KEY = "timenook.appUsageExpanded";
  function isExpanded() {
    try {
      return localStorage.getItem(EXPAND_KEY) === "1";
    } catch (error) {
      return false;
    }
  }
  function setExpanded(value) {
    try {
      localStorage.setItem(EXPAND_KEY, value ? "1" : "0");
    } catch (error) {
    }
  }
  function fmtUsage(seconds) {
    const s = Math.max(0, Math.round(Number(seconds) || 0));
    if (s >= 3600) return `${(s / 3600).toFixed(1)}h`;
    if (s >= 60) return `${Math.round(s / 60)}m`;
    return s > 0 ? `${s}s` : "\u2014";
  }
  function checkedApps() {
    return Array.from(selected).filter((name) => rowFor(name));
  }
  function handleAppMergeChange(event) {
    const target = event.target;
    if (!target?.matches?.("input[data-app]")) return;
    if (target.checked) selected.add(target.dataset.app);
    else selected.delete(target.dataset.app);
    syncAppMergeSelection();
  }
  function applySelection() {
    document.querySelectorAll("#appMergeBody input[data-app]").forEach((node) => {
      node.checked = selected.has(node.dataset.app);
    });
  }
  function rowFor(app) {
    return usageRows.find((row) => row.app === app);
  }
  function labelOf(app) {
    return rowFor(app)?.display || displayAppName(app);
  }
  function fileName(path) {
    return String(path || "").split(/[\\/]/).pop() || "";
  }
  function invalidateAppUsage() {
    state.appUsageLoaded = false;
  }
  function syncAppMergeSelection() {
    const checked = checkedApps();
    const select = $("#appMergeTarget");
    const mergeButton = $("#appMergeBtn");
    const deleteButton = $("#appMergeDelete");
    const hint = $("#appMergeHint");
    const custom = $("#appMergeCustom");
    if (select) {
      select.innerHTML = checked.length ? checked.map((name) => `<option value="${esc(name)}">${esc(labelOf(name))}</option>`).join("") : '<option value="">\u2014</option>';
    }
    const target = (custom?.value || "").trim() || select?.value || "";
    if (mergeButton) mergeButton.disabled = !checked.length || !target;
    if (deleteButton) deleteButton.disabled = !checked.length;
    if (hint) {
      const visibleApps = new Set(
        Array.from(document.querySelectorAll("#appMergeBody input[data-app]")).map(
          (node) => node.dataset.app
        )
      );
      const folded = checked.filter((name) => !visibleApps.has(name)).length;
      if (!checked.length) hint.textContent = "\u5148\u52FE\u9009\u8981\u5408\u5E76\u6216\u5220\u9664\u7684\u5E94\u7528";
      else if (checked.length === 1) hint.textContent = `\u628A\u300C${labelOf(checked[0])}\u300D\u6539\u540D\u4E3A\u300C${target || "\u2026"}\u300D`;
      else hint.textContent = `\u628A ${checked.length} \u4E2A\u5E94\u7528\u5408\u5E76\u4E3A\u300C${target || "\u2026"}\u300D`;
      if (folded > 0) hint.textContent += `\uFF08\u542B ${folded} \u4E2A\u6298\u53E0\u884C\uFF09`;
    }
  }
  function rowHtml(row) {
    const shown = row.display || labelOf(row.app);
    const renamed = shown !== row.app;
    return `
      <tr>
        <td><input type="checkbox" data-app="${esc(row.app)}" aria-label="${esc(row.app)}"></td>
        <td class="appmerge-name">${esc(shown)}${renamed ? `<small class="appmerge-raw">\u539F\u59CB\uFF1A${esc(row.app)}</small>` : ""}</td>
        <td>${fmtUsage(row.total_seconds)}</td>
        <td>${fmtUsage(row.year_seconds)}</td>
        <td>${fmtUsage(row.month_seconds)}</td>
        <td>${fmtUsage(row.week_seconds)}</td>
        <td>${Number(row.segments) || 0}</td>
        <td class="appmerge-exe" title="${esc(row.exe || "")}">${esc(fileName(row.exe) || "\u2014")}</td>
      </tr>`;
  }
  function renderAppUsage(rows) {
    const body = $("#appMergeBody");
    if (!body) return;
    const loading = $("#appMergeLoading");
    if (loading) loading.hidden = true;
    usageRows = Array.isArray(rows) ? rows : [];
    const toggle = $("#appMergeToggle");
    const count = $("#appMergeCount");
    if (!usageRows.length) {
      body.innerHTML = '<tr><td colspan="8" class="appmerge-empty">\u8FD8\u6CA1\u6709\u8BB0\u5F55\u5230\u5E94\u7528\u4F7F\u7528\u65F6\u95F4\u3002</td></tr>';
      if (toggle) toggle.hidden = true;
      if (count) count.textContent = "";
      syncAppMergeSelection();
      return;
    }
    const expanded = isExpanded();
    const visible = expanded ? usageRows : usageRows.slice(0, PAGE_SIZE);
    body.innerHTML = visible.map(rowHtml).join("");
    applySelection();
    if (toggle) {
      toggle.hidden = usageRows.length <= PAGE_SIZE;
      toggle.textContent = expanded ? "\u6536\u8D77" : "\u5C55\u5F00\u5168\u90E8";
      toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    }
    if (count) {
      count.textContent = usageRows.length > PAGE_SIZE && !expanded ? `\u5171 ${usageRows.length} \u4E2A\u5E94\u7528\uFF0C\u6309\u603B\u65F6\u957F\u6392\u5E8F\uFF0C\u663E\u793A\u524D ${PAGE_SIZE} \u4E2A` : `\u5171 ${usageRows.length} \u4E2A\u5E94\u7528`;
    }
    syncAppMergeSelection();
  }
  function toggleAppUsageExpanded() {
    setExpanded(!isExpanded());
    renderAppUsage(usageRows);
  }
  async function loadAppUsage() {
    const loading = $("#appMergeLoading");
    if (loading) loading.hidden = false;
    try {
      const response = await fetch("/api/app-usage", {
        cache: "no-store",
        headers: { "X-Timenook": API_TOKEN }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      renderAppUsage(data.rows);
      state.appUsageLoaded = true;
    } catch (error) {
      if (loading) loading.hidden = true;
      showToast("\u5E94\u7528\u65F6\u957F\u52A0\u8F7D\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
    }
  }
  async function refreshAfterMutation(target, removed) {
    selected.clear();
    if ($("#appMergeCustom")) $("#appMergeCustom").value = "";
    await loadAppUsage();
    await load({ silent: true });
    await loadCalendar(state.calendarYear);
    loadReview();
    showToast(
      removed === void 0 ? `\u5DF2\u5408\u5E76\u5230\u300C${target}\u300D` : `\u5DF2\u5220\u9664 ${removed} \u6761\u8BB0\u5F55`
    );
  }
  async function mergeSelectedApps() {
    const checked = checkedApps();
    if (!checked.length) return;
    const target = (($("#appMergeCustom")?.value || "").trim() || $("#appMergeTarget")?.value || "").trim();
    if (!target) {
      showToast("\u8BF7\u586B\u5199\u5408\u5E76\u540E\u7684\u540D\u79F0");
      return;
    }
    const sources = checked.filter((name) => name !== target);
    if (!sources.length) {
      showToast("\u5408\u5E76\u540D\u79F0\u4E0E\u6240\u9009\u5E94\u7528\u76F8\u540C");
      return;
    }
    const ok = await askConfirm({
      title: "\u5408\u5E76\u5E94\u7528\u8BB0\u5F55",
      message: sources.length === 1 ? `\u5C06\u628A\u300C${labelOf(sources[0])}\u300D\u7684\u5386\u53F2\u8BB0\u5F55\u5408\u5E76\u5230\u300C${labelOf(target)}\u300D\uFF0C\u64CD\u4F5C\u524D\u4F1A\u81EA\u52A8\u5907\u4EFD\u6570\u636E\u5E93\u3002` : `\u5C06\u628A\u300C${sources.map(labelOf).join("\u3001")}\u300D\u7684\u5386\u53F2\u8BB0\u5F55\u5408\u5E76\u5230\u300C${labelOf(target)}\u300D\uFF0C\u64CD\u4F5C\u524D\u4F1A\u81EA\u52A8\u5907\u4EFD\u6570\u636E\u5E93\u3002`,
      confirmText: "\u5408\u5E76"
    });
    if (!ok) return;
    const button = $("#appMergeBtn");
    if (button) button.disabled = true;
    try {
      const targetRow = rowFor(target);
      const payload = {
        confirm: true,
        target,
        sources,
        target_app_id: targetRow?.app_id || "",
        source_app_ids: checked.map((name) => rowFor(name)?.app_id || "").filter((id) => id && id !== (targetRow?.app_id || ""))
      };
      const result = await postJSON("/api/app-merge", payload);
      await refreshAfterMutation(target, void 0);
      showToast(`\u5DF2\u5408\u5E76 ${result.segments} \u6761\u8BB0\u5F55\u5230\u300C${labelOf(target)}\u300D`);
    } catch (error) {
      showToast(error?.message ? `\u5408\u5E76\u5931\u8D25\uFF1A${error.message}` : "\u5408\u5E76\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
    } finally {
      if (button) button.disabled = false;
      syncAppMergeSelection();
    }
  }
  async function deleteSelectedApps() {
    const checked = checkedApps();
    if (!checked.length) return;
    const total = checked.reduce((sum, name) => sum + (Number(rowFor(name)?.segments) || 0), 0);
    const ok = await askConfirm({
      title: "\u5220\u9664\u5E94\u7528\u8BB0\u5F55",
      message: checked.length === 1 ? `\u5C06\u6C38\u4E45\u5220\u9664\u300C${labelOf(checked[0])}\u300D\u7684\u5168\u90E8 ${total} \u6761\u4F7F\u7528\u8BB0\u5F55\u3002\u64CD\u4F5C\u524D\u4F1A\u81EA\u52A8\u5907\u4EFD\u6570\u636E\u5E93\uFF0C\u754C\u9762\u5185\u65E0\u6CD5\u64A4\u9500\u3002` : `\u5C06\u6C38\u4E45\u5220\u9664\u6240\u9009 ${checked.length} \u4E2A\u5E94\u7528\uFF08${checked.map(labelOf).join("\u3001")}\uFF09\u7684\u5168\u90E8 ${total} \u6761\u4F7F\u7528\u8BB0\u5F55\u3002\u64CD\u4F5C\u524D\u4F1A\u81EA\u52A8\u5907\u4EFD\u6570\u636E\u5E93\uFF0C\u754C\u9762\u5185\u65E0\u6CD5\u64A4\u9500\u3002`,
      confirmText: "\u5220\u9664"
    });
    if (!ok) return;
    const button = $("#appMergeDelete");
    if (button) button.disabled = true;
    try {
      const result = await postJSON("/api/app-delete-records", {
        confirm: true,
        apps: checked,
        app_ids: checked.map((name) => rowFor(name)?.app_id || "").filter(Boolean)
      });
      await refreshAfterMutation(void 0, result.removed);
    } catch (error) {
      showToast(error?.message ? `\u5220\u9664\u5931\u8D25\uFF1A${error.message}` : "\u5220\u9664\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5");
    } finally {
      if (button) button.disabled = false;
      syncAppMergeSelection();
    }
  }

  // src/commands.js
  var COMMAND_PAGES = [
    { label: "\u603B\u89C8", nav: "overview", hint: "\u9875\u9762" },
    { label: "\u65F6\u95F4\u7EBF", nav: "timeline", hint: "\u9875\u9762" },
    { label: "\u5206\u7C7B\u6D1E\u5BDF", nav: "insights", hint: "\u9875\u9762" },
    { label: "\u4E00\u5468\u8282\u594F", nav: "weekly", hint: "\u9875\u9762" },
    { label: "\u65F6\u95F4\u65E5\u5386", nav: "calendar", hint: "\u9875\u9762" },
    { label: "\u590D\u76D8", nav: "review", hint: "\u9875\u9762" }
  ];
  function commandItems() {
    const items = COMMAND_PAGES.map((page) => ({ ...page, kind: "page" }));
    items.push(
      { kind: "action", label: "\u56DE\u5230\u4ECA\u5929", hint: "\u5BFC\u822A", run: () => goToday() },
      { kind: "action", label: "\u6682\u505C / \u7EE7\u7EED\u8BB0\u5F55", hint: "\u8BB0\u5F55", run: () => toggleTracking() },
      { kind: "action", label: "\u6253\u5F00\u8BBE\u7F6E", hint: "\u8BBE\u7F6E", run: () => openSettings() },
      { kind: "action", label: "\u7ACB\u5373\u5907\u4EFD", hint: "\u6570\u636E", run: () => backupNow() },
      { kind: "action", label: "\u6253\u5F00\u6570\u636E\u6587\u4EF6\u5939", hint: "\u6570\u636E", run: () => postJSON("/api/open-data", {}).then(() => showToast("\u5DF2\u6253\u5F00\u6570\u636E\u6587\u4EF6\u5939")).catch(() => showToast("\u65E0\u6CD5\u6253\u5F00\u6587\u4EF6\u5939")) }
    );
    for (const app of state.data?.apps || []) {
      items.push({
        kind: "app",
        label: displayAppName(app.name),
        raw: app.name,
        hint: fmtDuration(app.seconds, "compact"),
        run: () => {
          state.rankSearch = String(app.name);
          const input = $("#rankSearch");
          if (input) input.value = state.rankSearch;
          if (state.data) renderRanking(state.data);
          document.getElementById("ranking")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    }
    return items;
  }
  function renderCommandResults(query = "") {
    const box = $("#commandResults");
    if (!box) return;
    const needle = query.trim().toLowerCase();
    const items = commandItems().filter((item) => {
      if (!needle) return true;
      return `${item.label} ${item.raw || ""} ${item.hint || ""}`.toLowerCase().includes(needle);
    });
    state.commandIndex = Math.min(state.commandIndex, Math.max(0, items.length - 1));
    if (!items.length) {
      box.innerHTML = `<div class="command-empty">\u6CA1\u6709\u5339\u914D\u7684\u5E94\u7528\u3001\u9875\u9762\u6216\u64CD\u4F5C</div>`;
      return;
    }
    box.innerHTML = items.map(
      (item, index) => `<button type="button" class="command-item${index === state.commandIndex ? " active" : ""}" data-command-index="${index}">
      <span class="command-icon">${item.kind === "app" ? "\u25F7" : item.kind === "page" ? "\u2197" : "\xB7"}</span>
      <span>${esc(item.label)}${item.raw && item.raw !== item.label ? `<span class="command-raw">${esc(item.raw)}</span>` : ""}</span>
      <small>${esc(item.hint || "")}</small>
    </button>`
    ).join("");
    box.querySelectorAll("[data-command-index]").forEach((button) => {
      button.addEventListener("click", () => runCommandItem(items[Number(button.dataset.commandIndex)]));
    });
    box._commandItems = items;
  }
  function openCommandPalette() {
    const palette = $("#commandPalette");
    if (!palette) return;
    state.commandIndex = 0;
    palette.hidden = false;
    document.body.classList.add("modal-open");
    const input = $("#commandInput");
    input.value = "";
    renderCommandResults("");
    requestAnimationFrame(() => input.focus());
  }
  function closeCommandPalette() {
    const palette = $("#commandPalette");
    if (!palette || palette.hidden) return;
    palette.hidden = true;
    if (!anyModalOpen()) document.body.classList.remove("modal-open");
  }
  function runCommandItem(item) {
    if (!item) return;
    closeCommandPalette();
    if (item.kind === "page") {
      document.querySelector(`[data-nav="${item.nav}"]`)?.click();
      return;
    }
    if (typeof item.run === "function") item.run();
  }

  // src/tooltips.js
  var tipNode = null;
  function showTooltip(el, event) {
    const tip = $("#tooltip");
    tip.innerHTML = "";
    const head = document.createElement("div");
    head.className = "tip-head";
    const square = document.createElement("i");
    square.className = "tip-square";
    square.style.setProperty("--tip-color", el.dataset.tipColor || "var(--lime)");
    const title = document.createElement("span");
    title.textContent = el.dataset.tipTitle || "";
    head.append(square, title);
    const meta = document.createElement("div");
    meta.className = "tip-time";
    meta.textContent = el.dataset.tipMeta || "";
    tip.append(head, meta);
    if (el.dataset.tipDetail) {
      const detail = document.createElement("div");
      detail.className = "tip-title";
      detail.textContent = el.dataset.tipDetail;
      tip.appendChild(detail);
    }
    tip.hidden = false;
    tipNode = el;
    positionTooltip(event);
  }
  function positionTooltip(event) {
    const tip = $("#tooltip");
    if (tip.hidden) return;
    const pad2 = 12;
    const rect = tip.getBoundingClientRect();
    let x = (event.clientX || 0) + 14;
    let y = (event.clientY || 0) + 16;
    if (x + rect.width > window.innerWidth - pad2) x = (event.clientX || 0) - rect.width - 12;
    if (y + rect.height > window.innerHeight - pad2) y = (event.clientY || 0) - rect.height - 12;
    tip.style.left = `${Math.max(pad2, x)}px`;
    tip.style.top = `${Math.max(pad2, y)}px`;
  }
  function hideTooltip() {
    $("#tooltip").hidden = true;
    tipNode = null;
  }

  // src/events.js
  function bindEvents() {
    $$("[data-period]").forEach((button) => {
      button.addEventListener("click", () => changePeriod(button.dataset.period));
    });
    $("#pauseBtn").addEventListener("click", toggleTracking);
    $("#refreshBtn").addEventListener("click", () => load());
    $("#prevDay").addEventListener("click", () => shiftDay(-1));
    $("#nextDay").addEventListener("click", () => shiftDay(1));
    $("#topPrevDay").addEventListener("click", () => shiftDay(-1));
    $("#topNextDay").addEventListener("click", () => shiftDay(1));
    $("#topDateToday").addEventListener("click", toggleDatePicker);
    $("#datePickerPrevMonth").addEventListener("click", () => {
      const current = new Date(state.pickerYear, state.pickerMonth - 1, 1);
      state.pickerYear = current.getFullYear();
      state.pickerMonth = current.getMonth();
      renderDatePicker();
    });
    $("#datePickerNextMonth").addEventListener("click", () => {
      const current = new Date(state.pickerYear, state.pickerMonth + 1, 1);
      state.pickerYear = current.getFullYear();
      state.pickerMonth = current.getMonth();
      renderDatePicker();
    });
    $("#datePickerToday").addEventListener("click", goToday);
    $("#datePickerGrid").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-date]");
      if (button) choosePickerDate(button.dataset.date);
    });
    document.addEventListener("pointerdown", (event) => {
      if ($("#datePicker").hidden) return;
      if ($("#datePicker").contains(event.target) || $("#topDateToday").contains(event.target)) return;
      closeDatePicker();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("#datePicker").hidden) closeDatePicker();
    });
    $("#todayJump").addEventListener("click", goToday);
    $("#settingsBtn").addEventListener("click", openSettings);
    $("#settingsBtnMobile").addEventListener("click", openSettings);
    $$("[data-settings-tab]").forEach((button) => {
      button.addEventListener("click", () => activateSettingsTab(button.dataset.settingsTab));
    });
    $$("[data-diagnostics-range]").forEach((button) => {
      button.addEventListener("click", () => {
        const range = Number(button.dataset.diagnosticsRange) || 300;
        state.diagnosticsRange = range;
        $$("[data-diagnostics-range]").forEach((item) => item.classList.toggle("active", item === button));
        loadDiagnostics();
      });
    });
    $("#diagnosticsRefresh")?.addEventListener("click", loadDiagnostics);
    $("#diagnosticsCopy")?.addEventListener("click", copyDiagnosticReport);
    $("#diagnosticsExport")?.addEventListener("click", exportDiagnostics);
    $("#timelineZoomOut").addEventListener("click", () => stepTimelineZoom(-1));
    $("#timelineZoomIn").addEventListener("click", () => stepTimelineZoom(1));
    $("#timelineZoomReset").addEventListener("click", resetTimelineZoom);
    $("#rankList").addEventListener("pointerover", (event) => {
      const item = event.target.closest(".rank-item");
      if (!item || !event.currentTarget.contains(item)) return;
      const app = item.dataset.app || "";
      if (state.hoveredRankApp === app) return;
      state.hoveredRankApp = app;
      applyTimelineAppHighlight(app);
    });
    $("#rankList").addEventListener("pointerleave", () => {
      state.hoveredRankApp = null;
      applyTimelineAppHighlight("");
    });
    $("#rankList").addEventListener("change", (event) => {
      const select = event.target.closest(".rank-category");
      if (!select) return;
      saveAppCategory(select.dataset.app || "", select.value);
    });
    $("#recentList").addEventListener("pointerover", (event) => {
      const item = event.target.closest(".recent-item");
      if (!item || !event.currentTarget.contains(item)) return;
      const id = item.dataset.segmentId;
      if (!id || state.hoveredRecentId === id) return;
      state.hoveredRecentId = id;
      state.hoveredRecentApp = item.dataset.app || "";
      state.hoveredRecentDate = item.dataset.date || "";
      applyTimelineDetailHighlight(id);
      applyWeekDetailHighlight(state.hoveredRecentApp, state.hoveredRecentDate);
    });
    $("#recentList").addEventListener("pointerleave", () => {
      state.hoveredRecentId = null;
      state.hoveredRecentApp = null;
      state.hoveredRecentDate = null;
      applyTimelineDetailHighlight("");
      applyWeekDetailHighlight("", "");
    });
    $("#rankList").addEventListener("click", (event) => {
      const renameButton = event.target.closest("[data-rename-app]");
      if (renameButton) {
        event.preventDefault();
        event.stopPropagation();
        openRenameApp(
          renameButton.dataset.renameApp || "",
          renameButton.dataset.renameAppId || ""
        );
        return;
      }
      const deleteButton = event.target.closest(".rank-delete");
      if (deleteButton) {
        event.preventDefault();
        event.stopPropagation();
        deleteAppUsage(deleteButton.dataset.deleteApp || "");
        return;
      }
      const button = event.target.closest(".rank-color-button");
      if (!button) return;
      const app = button.dataset.colorApp || "";
      if (!app) return;
      if (event.shiftKey) {
        closeColorPopover();
        saveAppColor(app, null);
        return;
      }
      openAppColorPopover(app, button);
    });
    $("#rankList").addEventListener("keydown", (event) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const button = event.target.closest(".rank-color-button");
      if (!button) return;
      event.preventDefault();
      closeColorPopover();
      saveAppColor(button.dataset.colorApp || "", null);
    });
    $("#colorIconStyle").addEventListener("click", (event) => {
      const button = event.target.closest("[data-icon-style]");
      const app = state.appColorTarget;
      if (!button || !app) return;
      if (button.dataset.iconStyle === "custom") {
        $("#colorCustomIconInput").value = "";
        $("#colorCustomIconInput").click();
        return;
      }
      saveAppIconStyle(app, button.dataset.iconStyle || "auto");
    });
    $("#colorCustomIconInput").addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      const app = state.appColorTarget;
      event.target.value = "";
      if (file && app) uploadCustomIcon(app, file);
    });
    $("#colorPopoverClose").addEventListener("click", closeColorPopover);
    $("#renameClose").addEventListener("click", closeRenameApp);
    $("#renameCancel").addEventListener("click", closeRenameApp);
    $("#renameSave").addEventListener("click", saveAppName);
    $("#identityClose").addEventListener("click", closeIdentityCorrection);
    $("#identityCancel").addEventListener("click", closeIdentityCorrection);
    $("#identitySave").addEventListener("click", saveIdentityCorrection);
    $("#identityKind").addEventListener("change", syncIdentityValue);
    $("#identityModal").addEventListener("click", (event) => {
      if (event.target === $("#identityModal")) closeIdentityCorrection();
    });
    $("#renameModal").addEventListener("click", (event) => {
      if (event.target === $("#renameModal")) closeRenameApp();
    });
    $("#renameInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        saveAppName();
      }
    });
    $("#appDayClose").addEventListener("click", closeAppDayDetail);
    $("#appDayDone").addEventListener("click", closeAppDayDetail);
    $("#appDayModal").addEventListener("click", (event) => {
      if (event.target === $("#appDayModal")) closeAppDayDetail();
    });
    $("#colorSwatches").addEventListener("click", (event) => {
      const swatch = event.target.closest(".color-swatch");
      if (!swatch) return;
      const app = state.appColorTarget;
      if (!app) return;
      closeColorPopover();
      saveAppColor(app, swatch.dataset.color || "");
    });
    $("#colorReset").addEventListener("click", () => {
      const app = state.appColorTarget;
      if (!app) return;
      closeColorPopover();
      saveAppColor(app, null);
    });
    ["colorR", "colorG", "colorB"].forEach((id) => {
      $(`#${id}`).addEventListener("input", customColorFromSliders);
    });
    $("#colorHex").addEventListener("input", () => {
      const normalized = normalizeHexColor($("#colorHex").value);
      if (normalized) setCustomColorValue(normalized, false);
    });
    $("#colorHex").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        applyCustomColor();
      }
    });
    $("#colorApply").addEventListener("click", applyCustomColor);
    document.addEventListener("pointerdown", (event) => {
      const popover = $("#colorPopover");
      if (popover.hidden) return;
      if (popover.contains(event.target) || event.target.closest(".rank-color-button")) return;
      closeColorPopover();
    });
    window.addEventListener("scroll", () => {
      if (!$("#colorPopover").hidden) closeColorPopover();
    }, { passive: true });
    window.addEventListener("resize", () => {
      if (!$("#colorPopover").hidden) closeColorPopover();
      reportNativeChromeMetrics();
    }, { passive: true });
    $("#timelineViewport").addEventListener("scroll", scheduleTimelineHScroll, { passive: true });
    window.addEventListener("resize", scheduleTimelineHScroll, { passive: true });
    let timelineDrag = null;
    let timelineDragFrame = 0;
    let timelinePendingScroll = null;
    const endTimelineDrag = () => {
      if (!timelineDrag) return;
      timelineDrag = null;
      document.documentElement.classList.remove("timeline-scroll-dragging");
      timelinePendingScroll = null;
      if (timelineDragFrame) {
        cancelAnimationFrame(timelineDragFrame);
        timelineDragFrame = 0;
      }
    };
    $("#timelineHScrollThumb").addEventListener("pointerdown", (event) => {
      const viewport = $("#timelineViewport");
      const thumb = $("#timelineHScrollThumb");
      timelineDrag = {
        startX: event.clientX,
        startScroll: viewport.scrollLeft,
        maxScroll: Math.max(1, viewport.scrollWidth - viewport.clientWidth),
        maxLeft: Math.max(1, viewport.clientWidth - thumb.getBoundingClientRect().width)
      };
      document.documentElement.classList.add("timeline-scroll-dragging");
      thumb.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    window.addEventListener("pointermove", (event) => {
      if (!timelineDrag) return;
      if (event.buttons === 0) {
        endTimelineDrag();
        return;
      }
      const delta = event.clientX - timelineDrag.startX;
      const next = timelineDrag.startScroll + delta / timelineDrag.maxLeft * timelineDrag.maxScroll;
      timelinePendingScroll = Math.max(0, Math.min(timelineDrag.maxScroll, next));
      if (timelineDragFrame) return;
      timelineDragFrame = requestAnimationFrame(() => {
        timelineDragFrame = 0;
        if (!timelineDrag || timelinePendingScroll === null) return;
        $("#timelineViewport").scrollLeft = timelinePendingScroll;
        timelinePendingScroll = null;
      });
    });
    window.addEventListener("pointerup", endTimelineDrag);
    window.addEventListener("pointercancel", endTimelineDrag);
    window.addEventListener("blur", endTimelineDrag);
    $("#timelineViewport").addEventListener("wheel", (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const viewport = $("#timelineViewport");
      const rect = viewport.getBoundingClientRect();
      const ratio = (event.clientX - rect.left + viewport.scrollLeft) / Math.max(1, viewport.scrollWidth);
      stepTimelineZoom(event.deltaY < 0 ? 1 : -1, ratio);
    }, { passive: false });
    $("#manualAddBtn").addEventListener("click", openManualModal);
    $("#manualClose").addEventListener("click", closeManualModal);
    $("#manualCancel").addEventListener("click", closeManualModal);
    $("#manualSave").addEventListener("click", saveManualEntry);
    $("#manualModal").addEventListener("click", (event) => {
      if (event.target === $("#manualModal")) closeManualModal();
    });
    $("#editClose").addEventListener("click", closeEditSegment);
    $("#editModal").addEventListener("click", (event) => {
      if (event.target === $("#editModal")) closeEditSegment();
    });
    $("#splitBtn").addEventListener("click", () => {
      const value = $("#splitAt").value;
      if (!value) return showToast("\u8BF7\u9009\u62E9\u62C6\u5206\u65F6\u95F4");
      editSegmentAction("split", { at: new Date(value).getTime() / 1e3 });
    });
    $("#editAwayBtn").addEventListener("click", () => editSegmentAction("away"));
    $("#editMergePrevBtn").addEventListener("click", () => editSegmentAction("merge", { direction: "prev" }));
    $("#editMergeNextBtn").addEventListener("click", () => editSegmentAction("merge", { direction: "next" }));
    $("#editDeleteBtn").addEventListener("click", () => editSegmentAction("delete"));
    $("#timelineSegments").addEventListener("click", (event) => {
      const segment = event.target.closest(".segment[data-segment-id]");
      if (segment) openEditSegment(segment.dataset.segmentId);
    });
    $("#recentList").addEventListener("click", (event) => {
      const item = event.target.closest(".recent-item[data-segment-id]");
      if (item) openEditSegment(item.dataset.segmentId);
    });
    $("#backupJsonBtn").addEventListener("click", () => downloadBackup("json", $("#backupJsonBtn")));
    $("#backupSqliteBtn").addEventListener("click", () => downloadBackup("sqlite", $("#backupSqliteBtn")));
    $("#backupNowBtn").addEventListener("click", backupNow);
    $("#openBackupDirBtn").addEventListener("click", openBackupFolder);
    $("#restoreBtn").addEventListener("click", () => $("#restoreFileInput").click());
    $("#restoreFileInput").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) restoreBackupFile(file);
    });
    $("#mergeBackupBtn").addEventListener("click", () => $("#mergeFileInput").click());
    $("#mergeFileInput").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) mergeBackupFile(file);
    });
    $("#repairDataBtn").addEventListener("click", repairData);
    $("#settingsClose").addEventListener("click", () => closeSettings());
    $("#settingsCancel").addEventListener("click", () => closeSettings());
    $("#settingsSave").addEventListener("click", saveSettings);
    $(".settings-tabs")?.addEventListener("keydown", handleSettingsTabKeys);
    $("#identityMappingsRefresh").addEventListener("click", loadIdentityMappings);
    $("#tourNext").addEventListener("click", () => showTourStep(1));
    $("#tourPrev").addEventListener("click", () => showTourStep(-1));
    $("#tourSkip").addEventListener("click", () => finishTour(false));
    $("#tourClose").addEventListener("click", () => finishTour(false));
    $("#startTourBtn").addEventListener("click", async () => {
      await closeSettings({ force: true });
      setTimeout(() => startTour(), 80);
    });
    window.addEventListener("resize", positionTour, { passive: true });
    document.addEventListener("scroll", positionTour, { capture: true, passive: true });
    $("#identityExport").addEventListener("click", exportIdentityMappings);
    $("#identityMappings").addEventListener("click", (event) => {
      const button = event.target.closest("[data-identity-remove]");
      if (button) removeIdentityMapping(button.dataset.kind, button.dataset.value);
    });
    $("#restartAppBtn")?.addEventListener("click", restartApplication);
    $("#settingsModal").addEventListener("input", refreshSettingsDirty);
    $("#settingsModal").addEventListener("change", refreshSettingsDirty);
    $("#nightPanelTone").addEventListener("input", (event) => applyNightPanelTone(event.target.value));
    $$("[data-window-action]").forEach((button) => {
      button.addEventListener("click", () => windowAction(button.dataset.windowAction));
    });
    $$("[data-resize]").forEach((handle) => {
      handle.addEventListener("mousedown", beginWindowResize);
    });
    $("#windowChromeDrag").addEventListener("mousedown", beginWindowDrag);
    $("#windowChromeDrag").addEventListener("contextmenu", (event) => {
      event.preventDefault();
      windowAction("menu");
    });
    $("#windowChromeDrag").addEventListener("dblclick", () => windowAction("maximize"));
    $("#settingsModal").addEventListener("click", () => requestAnimationFrame(refreshSettingsDirty));
    $("#shortcutsSettings").addEventListener("click", (event) => {
      const capture = event.target.closest("[data-shortcut-capture]");
      if (capture) {
        state.shortcutCapture = capture.dataset.shortcutCapture;
        renderShortcutSettings();
        return;
      }
      const reset = event.target.closest("[data-shortcut-reset]");
      if (reset) {
        const action = reset.dataset.shortcutReset;
        state.shortcuts[action] = SHORTCUT_DEFAULTS[action];
        state.shortcutCapture = null;
        refreshShortcutSettings();
      }
    });
    $("#shortcutResetAll").addEventListener("click", () => {
      state.shortcuts = { ...SHORTCUT_DEFAULTS };
      state.shortcutCapture = null;
      refreshShortcutSettings();
    });
    $("#notifyTestBtn").addEventListener("click", testNotification);
    $("#goalScope").addEventListener("change", renderGoalTargets);
    $("#addGoalBtn").addEventListener("click", addGoalFromForm);
    $("#goalList").addEventListener("change", (event) => {
      const toggle = event.target.closest("[data-goal-toggle]");
      if (!toggle) return;
      const index = Number(toggle.dataset.goalToggle);
      if (state.goals[index]) {
        state.goals[index].enabled = toggle.checked;
        renderGoalSummary(state.data);
        refreshSettingsDirty();
      }
    });
    $("#goalList").addEventListener("click", (event) => {
      const remove = event.target.closest("[data-goal-delete]");
      if (!remove) return;
      state.goals.splice(Number(remove.dataset.goalDelete), 1);
      renderGoalSettings();
      renderGoalSummary(state.data);
      refreshSettingsDirty();
    });
    const commandInput = $("#commandInput");
    commandInput.addEventListener("input", () => {
      state.commandIndex = 0;
      renderCommandResults(commandInput.value);
    });
    commandInput.addEventListener("keydown", (event) => {
      const items = $("#commandResults")._commandItems || [];
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (!items.length) return;
        const delta = event.key === "ArrowDown" ? 1 : -1;
        state.commandIndex = (state.commandIndex + delta + items.length) % items.length;
        renderCommandResults(commandInput.value);
        $("#commandResults")?.querySelector(".command-item.active")?.scrollIntoView({ block: "nearest" });
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        runCommandItem(items[state.commandIndex]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeCommandPalette();
      }
    });
    $("#commandPalette").addEventListener("click", (event) => {
      if (event.target === $("#commandPalette")) closeCommandPalette();
    });
    document.addEventListener("keydown", (event) => {
      if (!state.shortcutCapture) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        state.shortcutCapture = null;
        renderShortcutSettings();
        return;
      }
      const binding = normalizeShortcut(event);
      if (!binding) return;
      if (RESERVED_SHORTCUTS.has(binding)) {
        showToast("\u8FD9\u4E2A\u7EC4\u5408\u88AB\u7CFB\u7EDF\u6216\u6D4F\u89C8\u5668\u5360\u7528\uFF0C\u8BF7\u6362\u4E00\u4E2A");
        return;
      }
      const action = state.shortcutCapture;
      const conflict = SHORTCUT_ACTIONS.find((item) => item.key !== action && currentShortcut(item.key) === binding);
      if (conflict) {
        showToast(`\u8BE5\u5FEB\u6377\u952E\u5DF2\u88AB\u300C${conflict.label}\u300D\u4F7F\u7528`);
        return;
      }
      state.shortcuts[action] = binding;
      state.shortcutCapture = null;
      refreshShortcutSettings();
    }, true);
    $("#autostartToggle").addEventListener("change", toggleAutostart);
    $("#resetAppearanceBtn").addEventListener("click", resetAppearance);
    $("#bootPreviewBtn").addEventListener("click", () => {
      const style = $("#bootStyleSelect").value;
      if (style === "custom" && !customBootInfo().url) {
        showToast("\u8BF7\u5148\u9009\u62E9\u81EA\u5B9A\u4E49\u52A8\u753B\u6587\u4EF6");
        return;
      }
      const audio = $("#bootPreviewAudio");
      const customSound = customSoundInfo();
      let soundUrl = customSound.url;
      if (!soundUrl && style !== "custom") {
        soundUrl = style === "hypergryph" ? "/boot-hg.wav" : "/boot.wav";
      }
      if (audio && soundUrl) {
        audio.src = soundUrl;
        try {
          audio.currentTime = 0;
          audio.volume = 0.85;
          const promise = audio.play();
          if (promise && promise.catch) promise.catch(() => {
          });
        } catch (error) {
        }
      }
      playBootSequence(style);
    });
    $("#bootStyleSelect").addEventListener("change", syncCustomBootControls);
    $("#bootCustomChoose").addEventListener("click", () => $("#bootCustomInput").click());
    $("#bootCustomInput").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) applyChosenBootAnimation(file);
    });
    $("#bootCustomRemove").addEventListener("click", removeCustomBootAnimation);
    $("#bootCustomSoundChoose").addEventListener("click", () => $("#bootCustomSoundInput").click());
    $("#bootCustomSoundInput").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) applyChosenBootSound(file);
    });
    $("#bootCustomSoundRemove").addEventListener("click", removeCustomBootSound);
    $("#fontScaleRange").addEventListener("input", (event) => {
      applyFontScale(Number(event.target.value));
    });
    $$("[data-font-scale]").forEach((button) => {
      button.addEventListener("click", () => {
        $("#fontScaleRange").value = button.dataset.fontScale;
        applyFontScale(Number(button.dataset.fontScale));
      });
    });
    [["Small", "small"], ["Body", "body"], ["Large", "large"]].forEach(([suffix, key]) => {
      $(`#fontScale${suffix}`).addEventListener("input", (event) => {
        applyFontGroupScales({
          ...{ small: state.fontScaleSmall, body: state.fontScaleBody, large: state.fontScaleLarge },
          [key]: Number(event.target.value)
        });
      });
    });
    $("#changelogBtn").addEventListener("click", openChangelog);
    $("#changelogClose").addEventListener("click", closeChangelog);
    $("#changelogModal").addEventListener("click", (event) => {
      if (event.target === $("#changelogModal")) closeChangelog();
    });
    $("#privacyAccept").addEventListener("click", acceptPrivacy);
    $("#openPrivacyNotice").addEventListener("click", openPrivacyNotice);
    $("#confirmCancel").addEventListener("click", () => finishConfirm(false));
    $("#confirmOk").addEventListener("click", () => finishConfirm(true));
    $("#confirmModal").addEventListener("click", (event) => {
      if (event.target === $("#confirmModal")) finishConfirm(false);
    });
    $("#excludeAdd").addEventListener("click", () => addPrivacyEntry("apps"));
    $("#keywordAdd").addEventListener("click", () => addPrivacyEntry("keywords"));
    $("#excludeInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addPrivacyEntry("apps");
      }
    });
    $("#keywordInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addPrivacyEntry("keywords");
      }
    });
    ["excludeChips", "keywordChips"].forEach((id) => {
      document.getElementById(id).addEventListener("click", (event) => {
        const button = event.target.closest("button[data-privacy-list]");
        if (!button) return;
        const rules = privacyRules();
        const list = button.dataset.privacyList === "apps" ? rules.ignored_apps : rules.title_keywords;
        const index = Number(button.dataset.index);
        if (Number.isInteger(index)) {
          list.splice(index, 1);
          savePrivacySettings(rules);
        }
      });
    });
    $("#titleFilterMode").addEventListener("change", () => {
      const rules = privacyRules();
      rules.title_filter_mode = $("#titleFilterMode").value;
      savePrivacySettings(rules);
    });
    $("#clearDataBtn").addEventListener("click", clearAllData);
    $$("#quickPause button").forEach((button) => {
      button.addEventListener("click", () => pauseFor(Number(button.dataset.pauseMinutes)));
    });
    $("#sidebarCollapse").addEventListener("click", () => {
      setSidebarCollapsed(!document.body.classList.contains("sidebar-collapsed"));
    });
    $("#modeBtn").addEventListener("click", () => {
      setTheme(state.themeColor, state.themeMode === "dark" ? "light" : "dark", state.themeGradient);
    });
    $$("#modeSwitch button").forEach((button) => {
      button.addEventListener("click", () => setTheme(state.themeColor, button.dataset.mode, state.themeGradient));
    });
    $("#themePicker").addEventListener("click", (event) => {
      const swatch = event.target.closest(".theme-swatch");
      if (!swatch) return;
      setTheme(swatch.dataset.color, state.themeMode, "");
    });
    $("#themeColor").addEventListener("input", (event) => {
      setTheme(event.target.value, state.themeMode, "");
    });
    $("#gradientPicker").addEventListener("click", (event) => {
      const swatch = event.target.closest(".gradient-swatch");
      if (!swatch) return;
      const start = swatch.dataset.gradStart;
      const end = swatch.dataset.gradEnd;
      setTheme(start, state.themeMode, `${start},${end}`);
    });
    $("#gradientClear").addEventListener("click", () => {
      setTheme(state.themeColor, state.themeMode, "");
    });
    $("#gradientApply").addEventListener("click", () => {
      const start = $("#gradientStart").value;
      const end = $("#gradientEnd").value;
      setTheme(start, state.themeMode, `${start},${end}`);
    });
    $("#calendarYear").addEventListener("change", () => loadCalendar(Number($("#calendarYear").value)));
    $("#calendarPrev").addEventListener("click", () => loadCalendar(state.calendarYear - 1));
    $("#calendarNext").addEventListener("click", () => loadCalendar(state.calendarYear + 1));
    $("#calendarThisYear").addEventListener("click", () => loadCalendar((/* @__PURE__ */ new Date()).getFullYear()));
    $("#yearGrid").addEventListener("click", (event) => {
      const cell = event.target.closest(".day-cell[data-date]");
      if (!cell || cell.disabled) return;
      openCalendarDay(cell.dataset.date);
    });
    $("#chooseBgBtn").addEventListener("click", () => $("#bgFileInput").click());
    $("#bgFileInput").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) applyChosenBackground(file);
    });
    $("#resetBgBtn").addEventListener("click", resetBackground);
    ["panelOpacity", "chromeOpacity", "veilOpacity", "panelBlur"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", previewAppearance);
    });
    $("#settingsModal").addEventListener("click", (event) => {
      if (event.target === $("#settingsModal")) closeSettings();
    });
    $("#openDataBtn").addEventListener("click", async () => {
      try {
        await postJSON("/api/open-data", {});
        showToast("\u5DF2\u6253\u5F00\u6570\u636E\u6587\u4EF6\u5939");
      } catch (error) {
        showToast("\u65E0\u6CD5\u6253\u5F00\u6587\u4EF6\u5939");
      }
    });
    $("#exportBtn").addEventListener("click", () => downloadBackup("csv", $("#exportBtn")));
    $("#quitBtn").addEventListener("click", quitApp);
    $("#retryBtn").addEventListener("click", () => load());
    renderRankCategories();
    const rankSearch = $("#rankSearch");
    let rankSearchTimer = null;
    rankSearch.addEventListener("input", () => {
      clearTimeout(rankSearchTimer);
      rankSearchTimer = setTimeout(() => {
        state.rankSearch = rankSearch.value;
        if (state.data) renderRanking(state.data);
      }, 90);
    });
    $("#rankSearchClear").addEventListener("click", () => {
      rankSearch.value = "";
      state.rankSearch = "";
      if (state.data) renderRanking(state.data);
      rankSearch.focus();
    });
    $("#rankCategories").addEventListener("click", (event) => {
      const button = event.target.closest("[data-rank-category]");
      if (!button) return;
      state.rankCategory = button.dataset.rankCategory || "all";
      if (state.data) renderRanking(state.data);
    });
    $("#showAllBtn").addEventListener("click", () => {
      state.expandedRanking = !state.expandedRanking;
      if (state.data) renderRanking(state.data);
    });
    $$("[data-rank-percent]").forEach((button) => {
      button.addEventListener("click", () => {
        const mode = button.dataset.rankPercent === "day" ? "day" : "active";
        if (state.rankPercentMode === mode) return;
        state.rankPercentMode = mode;
        try {
          localStorage.setItem("timenook.rank_percent", mode);
        } catch (error) {
        }
        if (state.data) renderRanking(state.data);
      });
    });
    $$("[data-week-view]").forEach((button) => {
      button.addEventListener("click", () => {
        state.weekView = button.dataset.weekView === "lines" ? "lines" : "bars";
        renderWeek(state.data);
      });
    });
    $("#weekLineLegend").addEventListener("click", (event) => {
      const button = event.target.closest("[data-week-line-toggle]");
      if (!button) return;
      const name = button.dataset.weekLineToggle;
      if (state.weekLineHidden.has(name)) state.weekLineHidden.delete(name);
      else state.weekLineHidden.add(name);
      renderWeekLines(state.data);
    });
    $("#weekLineLegend").addEventListener("mouseover", (event) => {
      const button = event.target.closest("[data-week-line-toggle]");
      if (!button || button.classList.contains("off")) {
        highlightWeekLine(null);
        return;
      }
      highlightWeekLine(button.dataset.weekLineToggle);
    });
    $("#weekLineLegend").addEventListener("mouseout", (event) => {
      const button = event.target.closest("[data-week-line-toggle]");
      if (!button) return;
      if (event.relatedTarget && button.contains(event.relatedTarget)) return;
      highlightWeekLine(null);
    });
    $("#weekLineLegend").addEventListener("mouseleave", () => highlightWeekLine(null));
    $$("[data-candle-style]").forEach((button) => {
      button.addEventListener("click", () => {
        state.intradayStyle = button.dataset.candleStyle === "candle" ? "candle" : "line";
        $$("[data-candle-style]").forEach((node) => node.classList.toggle("active", node === button));
        hideCandleTooltip();
        if (state.intradayData) renderIntraday(state.intradayData);
      });
    });
    $$("[data-candle-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        state.candleMode = button.dataset.candleMode === "multi" ? "multi" : "intraday";
        $$("[data-candle-mode]").forEach((node) => node.classList.toggle("active", node === button));
        hideCandleTooltip();
        updateCandleControls();
        if (state.candleMode === "intraday") {
          if (state.intradayDay === state.selectedDay && state.intradayData) renderIntraday(state.intradayData);
          else loadIntraday();
        } else if (state.candleDay === state.selectedDay && state.candleData) {
          renderCandles(state.candleData);
        } else {
          loadCandles();
        }
      });
    });
    $$("[data-candle-metric]").forEach((button) => {
      button.addEventListener("click", () => {
        state.candleMetric = button.dataset.candleMetric === "total" ? "total" : "intensity";
        $$("[data-candle-metric]").forEach((node) => node.classList.toggle("active", node === button));
        hideCandleTooltip();
        if (state.candleData) renderCandles(state.candleData);
      });
    });
    $$("[data-candle-days]").forEach((button) => {
      button.addEventListener("click", () => {
        state.candleDays = Number(button.dataset.candleDays) || 14;
        $$("[data-candle-days]").forEach((node) => node.classList.toggle("active", node === button));
        hideCandleTooltip();
        loadCandles();
      });
    });
    $("#candleChart").addEventListener("pointermove", (event) => {
      const group = event.target.closest(".candle-group");
      if (!group) {
        hideCandleTooltip();
        return;
      }
      if (state.candleMode === "intraday") showIntradayTooltip(Number(group.dataset.index), event);
      else showCandleTooltip(Number(group.dataset.index), event);
    });
    $("#candleChart").addEventListener("pointerleave", hideCandleTooltip);
    $("#weekChart").addEventListener("click", async (event) => {
      const part = event.target.closest(".bar-part[data-app]");
      if (part) {
        event.preventDefault();
        openAppDayDetail(part.dataset.date, part.dataset.app);
        return;
      }
      const col = event.target.closest(".week-col");
      if (!col) return;
      state.selectedDay = col.dataset.date;
      await load();
      const timeline = document.getElementById("timeline");
      if (timeline) timeline.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#liveChip").addEventListener("click", () => {
      const card = $(".now-card");
      card.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    $("#timelineSegments").addEventListener("scroll", hideTooltip, { passive: true });
    window.addEventListener("scroll", hideTooltip, { passive: true });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("#confirmModal").hidden) {
        event.preventDefault();
        finishConfirm(false);
        return;
      }
      if (event.key === "Escape" && document.activeElement?.id === "rankSearch") {
        const input = $("#rankSearch");
        if (input.value) {
          input.value = "";
          state.rankSearch = "";
          if (state.data) renderRanking(state.data);
          event.preventDefault();
          return;
        }
      }
      if (event.key === "Escape") {
        if (state.expandedChart) {
          event.preventDefault();
          closeExpandedChart();
          return;
        }
        if (state.tourActive) {
          event.preventDefault();
          finishTour(false);
          return;
        }
        const privacyRefOpen = state.privacyReference && !$("#privacyModal").hidden;
        if (state.modalOpen && !privacyRefOpen) closeSettings();
        if (!$("#editModal").hidden) closeEditSegment();
        if (!$("#manualModal").hidden) closeManualModal();
        if (!$("#appDayModal").hidden) closeAppDayDetail();
        if (!$("#renameModal").hidden) closeRenameApp();
        if (!$("#identityModal").hidden) closeIdentityCorrection();
        if (!$("#changelogModal").hidden) closeChangelog();
        if (!$("#colorPopover").hidden) closeColorPopover();
        hideTooltip();
      }
      if (event.key === "Escape" && !$("#privacyModal").hidden) {
        if (state.privacyReference) closePrivacyNotice();
        event.preventDefault();
      }
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.matches("input, textarea, select") || target.isContentEditable);
      const modalOpen = anyModalOpen() || !$("#confirmModal").hidden || !$("#datePicker").hidden;
      if (!modalOpen && !typing) {
        if (normalizeShortcut(event) === currentShortcut("undo")) {
          event.preventDefault();
          undoLastEdit();
          return;
        }
        if (normalizeShortcut(event) === currentShortcut("command_palette")) {
          event.preventDefault();
          openCommandPalette();
          return;
        }
        if (normalizeShortcut(event) === currentShortcut("toggle_tracking")) {
          event.preventDefault();
          toggleTracking();
          return;
        }
        if (normalizeShortcut(event) === currentShortcut("today")) {
          event.preventDefault();
          goToday();
          return;
        }
        if (normalizeShortcut(event) === currentShortcut("focus_search")) {
          event.preventDefault();
          $("#rankSearch").focus();
          return;
        }
        if (normalizeShortcut(event) === currentShortcut("help")) {
          event.preventDefault();
          openShortcutsHelp();
          return;
        }
        if (normalizeShortcut(event) === currentShortcut("prev_day")) {
          event.preventDefault();
          shiftDay(-1);
          return;
        }
        if (normalizeShortcut(event) === currentShortcut("next_day")) {
          event.preventDefault();
          shiftDay(1);
        }
      }
    });
    document.addEventListener("pointerover", (event) => {
      const target = event.target.closest?.("[data-tip]");
      if (target && target !== tipNode) showTooltip(target, event);
    });
    document.addEventListener("pointermove", (event) => {
      if (tipNode) positionTooltip(event);
    });
    document.addEventListener("pointerout", (event) => {
      const target = event.target.closest?.("[data-tip]");
      if (target && tipNode && !target.contains(event.relatedTarget)) hideTooltip();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && !state.dead) load({ silent: true });
    });
    $$(".nav-item").forEach((item) => {
      item.addEventListener("click", (event) => {
        $$(".nav-item").forEach((nav) => nav.classList.remove("active"));
        item.classList.add("active");
        if (item.dataset.nav === "review") {
          event.preventDefault();
          state.reviewAnchor = state.selectedDay;
          const target = document.getElementById("review");
          loadReview().finally(() => {
            requestAnimationFrame(() => {
              target?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          });
        }
        if (item.dataset.nav === "appmerge") {
          event.preventDefault();
          invalidateAppUsage();
          const target = document.getElementById("appmerge");
          const scrollToSection = () => {
            requestAnimationFrame(() => {
              target?.scrollIntoView({ behavior: "smooth", block: "start" });
              scheduleActiveNav();
            });
          };
          scrollToSection();
          loadAppUsage().finally(scrollToSection);
          return;
        }
        scheduleActiveNav();
      });
    });
    $("#appMergeRefresh")?.addEventListener("click", () => loadAppUsage());
    $("#appMergeBtn")?.addEventListener("click", mergeSelectedApps);
    $("#appMergeDelete")?.addEventListener("click", deleteSelectedApps);
    $("#appMergeToggle")?.addEventListener("click", toggleAppUsageExpanded);
    $("#monthlyTrend")?.addEventListener("click", (event) => {
      if (event.target.closest?.(".trend-retry")) loadFocusTrend({ force: true });
    });
    $("#trendRange")?.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-trend-range]");
      if (button) setTrendRange(button.dataset.trendRange);
    });
    $("#appMergeBody")?.addEventListener("change", (event) => {
      if (event.target.matches?.("input[data-app]")) handleAppMergeChange(event);
    });
    $("#appMergeTarget")?.addEventListener("change", syncAppMergeSelection);
    $("#appMergeCustom")?.addEventListener("input", syncAppMergeSelection);
    $$("[data-review-period]").forEach((button) => {
      button.addEventListener("click", () => {
        state.reviewPeriod = button.dataset.reviewPeriod === "month" ? "month" : "week";
        loadReview();
      });
    });
    $("#reviewPrev").addEventListener("click", () => reviewShift(-1));
    $("#reviewNext").addEventListener("click", () => reviewShift(1));
    $("#reviewToday").addEventListener("click", () => {
      state.reviewAnchor = state.today;
      loadReview();
    });
    $("#reviewSave").addEventListener("click", saveReviewNotes);
    $("#reviewExportAI").addEventListener("click", exportReviewAI);
    window.addEventListener("scroll", scheduleActiveNav, { passive: true });
    window.addEventListener("resize", scheduleActiveNav, { passive: true });
    window.addEventListener("scroll", scheduleFloatingScrollbar, { passive: true });
    window.addEventListener("resize", scheduleFloatingScrollbar, { passive: true });
    let draggingScrollbar = null;
    let dragFrame = 0;
    let pendingScroll = null;
    const endScrollbarDrag = () => {
      if (!draggingScrollbar) return;
      draggingScrollbar = null;
      document.documentElement.classList.remove("scrollbar-dragging");
      pendingScroll = null;
      if (dragFrame) {
        cancelAnimationFrame(dragFrame);
        dragFrame = 0;
      }
    };
    $("#floatingScrollbarThumb").addEventListener("pointerdown", (event) => {
      const thumb = $("#floatingScrollbarThumb");
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const maxTop = Math.max(1, window.innerHeight - thumb.getBoundingClientRect().height);
      draggingScrollbar = {
        startY: event.clientY,
        startScroll: window.scrollY,
        maxScroll,
        maxTop
      };
      document.documentElement.classList.add("scrollbar-dragging");
      thumb.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    window.addEventListener("pointermove", (event) => {
      if (!draggingScrollbar) return;
      if (event.buttons === 0) {
        endScrollbarDrag();
        return;
      }
      const delta = event.clientY - draggingScrollbar.startY;
      const next = draggingScrollbar.startScroll + delta / draggingScrollbar.maxTop * draggingScrollbar.maxScroll;
      pendingScroll = Math.max(0, Math.min(draggingScrollbar.maxScroll, next));
      if (dragFrame) return;
      dragFrame = requestAnimationFrame(() => {
        dragFrame = 0;
        if (!draggingScrollbar || pendingScroll === null) return;
        window.scrollTo(0, pendingScroll);
        pendingScroll = null;
      });
    });
    window.addEventListener("pointerup", endScrollbarDrag);
    window.addEventListener("pointercancel", endScrollbarDrag);
    window.addEventListener("blur", endScrollbarDrag);
    scheduleActiveNav();
    scheduleFloatingScrollbar();
  }

  // src/main.js
  function init() {
    let cachedThemeColor = "#355f4d";
    let cachedThemeMode = "light";
    let cachedThemeGradient = "";
    try {
      cachedThemeColor = localStorage.getItem("timetrace.themeColor") || cachedThemeColor;
      cachedThemeMode = localStorage.getItem("timetrace.themeMode") || cachedThemeMode;
      cachedThemeGradient = localStorage.getItem("timetrace.themeGradient") || "";
    } catch (error) {
    }
    applyTheme(cachedThemeColor, cachedThemeMode, cachedThemeGradient);
    try {
      applyFontScale(localStorage.getItem("timenook.fontScale") || 100);
      applyFontGroupScales({
        small: localStorage.getItem("timenook.fontScaleSmall") || 100,
        body: localStorage.getItem("timenook.fontScaleBody") || 100,
        large: localStorage.getItem("timenook.fontScaleLarge") || 100
      });
    } catch (error) {
      applyFontScale(100);
      applyFontGroupScales({});
    }
    let collapsed = false;
    try {
      collapsed = localStorage.getItem("timetrace.sidebarCollapsed") === "1";
    } catch (error) {
    }
    if (params.get("sidebar") === "collapsed") collapsed = true;
    setSidebarCollapsed(collapsed);
    bindEvents();
    try {
      const savedZoom = Number(localStorage.getItem("timetrace.timelineZoom"));
      if (TIMELINE_ZOOM_LEVELS.includes(savedZoom)) state.timelineZoom = savedZoom;
      const savedPercent = localStorage.getItem("timenook.rank_percent");
      if (savedPercent === "day" || savedPercent === "active") state.rankPercentMode = savedPercent;
    } catch (error) {
    }
    applyTimelineZoom(state.timelineZoom, null, false);
    updateClock();
    const selectedYear = Number(state.selectedDay.slice(0, 4));
    const bounds = calendarYearBounds();
    if (selectedYear >= bounds.min && selectedYear <= bounds.max) {
      state.calendarYear = selectedYear;
    }
    populateCalendarYears();
    state.clockTimer = setInterval(updateClock, 1e3);
    applyMotionPreferences();
    applyLowMemoryMode(LOW_MEMORY_START);
    applyNightPanelTone(50);
    installChartExpandButtons();
    document.addEventListener("click", (event) => {
      if (!state.expandedChart) return;
      if (event.target.closest("#settingsBtn, #settingsBtnMobile, .nav-item")) closeExpandedChart();
    }, true);
    window.addEventListener("resize", () => {
      if (state.expandedChart) {
        applyChartStageBounds();
        centerExpandedCard();
      }
    }, { passive: true });
    if (MOTION_QUERY?.addEventListener) {
      MOTION_QUERY.addEventListener("change", applyMotionPreferences);
    }
    if (params.get("boot") !== "deferred" && params.get("boot") !== "off") {
      if ($("#bootScreen")) {
        document.body.classList.add("ui-booting");
        playBootSequence();
      } else {
        playEntrance();
      }
    } else if (params.get("boot") === "off") {
      playEntrance();
    }
    if (params.get("boot") === "deferred" || params.get("boot") === "off") {
      state.initialDataLoaded = true;
      load();
      loadReview();
      loadCalendar(state.calendarYear);
    }
    state.timer = setInterval(() => {
      if (!document.hidden && !state.modalOpen && !state.dead) load({ silent: true });
    }, 1e4);
  }
  init();
})();
