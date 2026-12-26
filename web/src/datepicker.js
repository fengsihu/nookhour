// 由 web/app.js 自动拆分（原行区间：3204-3294）。
// 请勿手工改动语义：该文件与原始 app.js 的行为一一对应。
import { load } from "./api.js";
import { $, addDays, esc, fmtDay, fmtDayLong, localISODate, parseLocalDate, setText } from "./dom.js";
import { state } from "./state.js";
import { WEEKDAYS } from "./texts.js";

export function updateTopDate() {
  const selected = parseLocalDate(state.selectedDay);
  setText("topDateWeekday", state.selectedDay === state.today ? "今天" : WEEKDAYS[selected.getDay()]);
  setText("topDateLabel", fmtDay(state.selectedDay));
  $("#topPrevDay").disabled = false;
  $("#topNextDay").disabled = state.selectedDay >= state.today;
}

export function datePickerLocale() {
  return window.I18N?.current?.() === "en" ? "en-US" : window.I18N?.current?.() === "ja" ? "ja-JP" : "zh-CN";
}

export function renderDatePicker() {
  const picker = $("#datePicker");
  const year = state.pickerYear;
  const month = state.pickerMonth;
  if (year == null || month == null) return;
  const locale = datePickerLocale();
  const monthDate = new Date(year, month, 1);
  $("#datePickerMonth").textContent = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "long",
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

export function openDatePicker() {
  const selected = parseLocalDate(state.selectedDay);
  state.pickerYear = selected.getFullYear();
  state.pickerMonth = selected.getMonth();
  renderDatePicker();
}

export function closeDatePicker() {
  $("#datePicker").hidden = true;
  $("#topDateToday").setAttribute("aria-expanded", "false");
}

export function toggleDatePicker() {
  if ($("#datePicker").hidden) openDatePicker();
  else closeDatePicker();
}

export function choosePickerDate(iso) {
  if (!iso || iso > state.today) return;
  state.selectedDay = iso;
  closeDatePicker();
  load();
}

export function shiftDay(delta) {
  closeDatePicker();
  const next = addDays(state.selectedDay, delta);
  if (next > state.today) return;
  state.selectedDay = next;
  load();
}

export function goToday() {
  closeDatePicker();
  state.selectedDay = state.today;
  load();
}
