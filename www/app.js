"use strict";
/* Crystal Water Reminder v1.0.0 — vanilla JS, localStorage only, no hardcoded keys. */

const SETTINGS_KEY = "cwr_settings_v1";
const INTAKE_KEY = "cwr_intake_v1";
const API_KEY_KEY = "cwr_gemini_api_key";
const DEFAULT_MODEL = "gemini-3.8-flash";

const DRINKS = [
  { id: "water",    name: "Water",        emoji: "💧", credit: 1.00 },
  { id: "coffee",   name: "Coffee",       emoji: "☕", credit: 0.90 },
  { id: "tea",      name: "Tea",          emoji: "🍵", credit: 0.95 },
  { id: "juice",    name: "Juice",        emoji: "🧃", credit: 0.85 },
  { id: "milk",     name: "Milk",         emoji: "🥛", credit: 0.90 },
  { id: "soda",     name: "Soda",         emoji: "🥤", credit: 0.85 },
  { id: "energy",   name: "Energy drink", emoji: "⚡", credit: 0.80 },
  { id: "sports",   name: "Sports drink", emoji: "🏃", credit: 0.98 },
  { id: "smoothie", name: "Smoothie",     emoji: "🍓", credit: 0.80 },
  { id: "soup",     name: "Soup",         emoji: "🍲", credit: 0.90 },
  { id: "alcohol",  name: "Alcohol",      emoji: "🍺", credit: 0.50 },
  { id: "other",    name: "Other",        emoji: "🫗", credit: 0.85 }
];
const QUICK_AMOUNTS = [100, 200, 250, 350, 500];

const PALETTES = [
  { id: "lagoon",   name: "Lagoon",   accent: "#22d3ee", accent2: "#38bdf8", top: "#67e8f9", bottom: "#0284c7" },
  { id: "berry",    name: "Berry",    accent: "#f472b6", accent2: "#a855f7", top: "#f9a8d4", bottom: "#9333ea" },
  { id: "citrus",   name: "Citrus",   accent: "#fb923c", accent2: "#facc15", top: "#fdba74", bottom: "#ea580c" },
  { id: "mint",     name: "Mint",     accent: "#34d399", accent2: "#2dd4bf", top: "#6ee7b7", bottom: "#059669" },
  { id: "grape",    name: "Grape",    accent: "#a78bfa", accent2: "#6366f1", top: "#c4b5fd", bottom: "#6d28d9" },
  { id: "coral",    name: "Coral",    accent: "#fb7185", accent2: "#f97316", top: "#fda4af", bottom: "#e11d48" },
  { id: "sunshine", name: "Sunshine", accent: "#facc15", accent2: "#fb923c", top: "#fde68a", bottom: "#d97706" },
  { id: "midnight", name: "Midnight", accent: "#818cf8", accent2: "#22d3ee", top: "#a5b4fc", bottom: "#1e3a8a" }
];

const DEFAULT_SETTINGS = {
  goalMl: 2500,
  units: "ml",
  weightKg: 70,
  activity: "light",
  remindersEnabled: true,
  reminderIntervalMin: 60,
  wakeTime: "07:00",
  sleepTime: "22:00",
  chimeEnabled: true,
  lastReminderAt: 0,
  palette: "lagoon",
  theme: "auto",
  glassClarity: 55,
  glassBlur: 18,
  glassOutlines: true,
  alwaysBlur: true,
  animationSpeed: "normal",
  uiSize: 100,
  geminiModel: DEFAULT_MODEL
};

let settings = loadSettings();
let intake = loadIntake();
let selectedDrinkId = "water";
let selectedAmountMl = 250;
let aiEstimate = null;        // { creditMl, reason, drinkId, amountMl, details }
let creditChoice = "standard"; // "standard" | "ai"
let historyRange = 7;
let currentDayKey = dayKey(new Date());
let toastTimer = null;

const $ = (id) => document.getElementById(id);

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(raw));
  } catch (e) { /* corrupted storage -> defaults */ }
  return Object.assign({}, DEFAULT_SETTINGS);
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* storage full/blocked */ }
}
function loadIntake() {
  try {
    const raw = localStorage.getItem(INTAKE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((e) => e && typeof e.ts === "number") : [];
  } catch (e) { return []; }
}
function saveIntake() {
  try { localStorage.setItem(INTAKE_KEY, JSON.stringify(intake)); } catch (e) { /* ignore */ }
}

function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}
function entriesForDay(key) { return intake.filter((e) => e.day === key); }
function totalForDay(key) {
  return entriesForDay(key).reduce((sum, e) => sum + (Number(e.creditMl) || 0), 0);
}
function drinkById(id) { return DRINKS.find((d) => d.id === id) || DRINKS[DRINKS.length - 1]; }
function escapeHtml(text) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function fmtAmount(ml) {
  const value = Math.round(ml);
  if (settings.units === "oz") return (value / 29.5735).toFixed(1) + " oz";
  return value.toLocaleString() + " ml";
}
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

/* ---------- Appearance ---------- */
function applyAppearance() {
  const palette = PALETTES.find((p) => p.id === settings.palette) || PALETTES[0];
  const root = document.documentElement;
  root.style.setProperty("--accent", palette.accent);
  root.style.setProperty("--accent-2", palette.accent2);
  root.style.setProperty("--accent-soft", hexToRgba(palette.accent, 0.22));
  root.style.setProperty("--water-top", palette.top);
  root.style.setProperty("--water-bottom", palette.bottom);
  // Clarity slider: 0 = frosted/opaque glass, 100 = crystal clear.
  root.style.setProperty("--glass-alpha", String(0.26 - (settings.glassClarity / 100) * 0.20));
  root.style.setProperty("--glass-blur", settings.glassBlur + "px");
  const factors = { off: 0, slow: 1.8, normal: 1, fast: 0.55 };
  root.style.setProperty("--anim-factor", String(factors[settings.animationSpeed] || 1));
  root.style.fontSize = (16 * settings.uiSize / 100) + "px";
  document.body.classList.toggle("anim-off", settings.animationSpeed === "off");
  document.body.classList.toggle("no-outlines", !settings.glassOutlines);
  document.body.classList.toggle("blur-all", !!settings.alwaysBlur);

  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const effective = settings.theme === "auto" ? (prefersDark ? "dark" : "light") : settings.theme;
  root.setAttribute("data-theme", effective);

  document.querySelectorAll("#paletteRow .palette-btn").forEach((btn) => {
    btn.classList.toggle("selected", btn.dataset.palette === settings.palette);
  });
  document.querySelectorAll("#themeControl .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themeChoice === settings.theme);
  });
  document.querySelectorAll("#animControl .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.animChoice === settings.animationSpeed);
  });
  $("clarityValue").textContent = settings.glassClarity + "%";
  $("blurValue").textContent = settings.glassBlur + "px";
  $("uiSizeValue").textContent = settings.uiSize + "%";
}
function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
}
function buildPalettes() {
  const row = $("paletteRow");
  row.innerHTML = "";
  PALETTES.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "palette-btn";
    btn.dataset.palette = p.id;
    btn.setAttribute("aria-label", p.name + " color");
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.background = "linear-gradient(135deg," + p.top + "," + p.bottom + ")";
    btn.appendChild(swatch);
    btn.appendChild(document.createTextNode(p.name));
    btn.addEventListener("click", () => {
      settings.palette = p.id;
      saveSettings();
      applyAppearance();
    });
    row.appendChild(btn);
  });
}

/* ---------- Today ---------- */
function buildDrinks() {
  const grid = $("drinkGrid");
  grid.innerHTML = "";
  DRINKS.forEach((drink) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "drink-btn" + (drink.id === selectedDrinkId ? " selected" : "");
    btn.dataset.drink = drink.id;
    btn.innerHTML = '<span class="drink-emoji">' + drink.emoji + '</span>' +
      escapeHtml(drink.name) +
      '<span class="drink-credit">counts ' + Math.round(drink.credit * 100) + '%</span>';
    btn.addEventListener("click", () => {
      selectedDrinkId = drink.id;
      clearAiEstimate();
      buildDrinks();
      updateCreditPreview();
    });
    grid.appendChild(btn);
  });
}
function buildQuickAmounts() {
  const wrap = $("quickAmounts");
  wrap.innerHTML = "";
  QUICK_AMOUNTS.forEach((ml) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip" + (ml === selectedAmountMl ? " selected" : "");
    btn.textContent = fmtAmount(ml);
    btn.addEventListener("click", () => setAmount(ml));
    wrap.appendChild(btn);
  });
}
function setAmount(ml) {
  selectedAmountMl = Math.max(10, Math.min(2000, Math.round(ml)));
  $("amountSlider").value = String(Math.min(1000, selectedAmountMl));
  $("amountLabel").textContent = fmtAmount(selectedAmountMl);
  clearAiEstimate();
  buildQuickAmounts();
  updateCreditPreview();
}
function standardCreditMl() {
  return Math.round(selectedAmountMl * drinkById(selectedDrinkId).credit);
}
function updateCreditPreview() {
  const drink = drinkById(selectedDrinkId);
  $("creditPreview").textContent =
    fmtAmount(selectedAmountMl) + " of " + drink.name.toLowerCase() +
    " counts as about " + fmtAmount(standardCreditMl()) + " toward your goal.";
  updateAskAiLabel();
}
function updateAskAiLabel() {
  const drink = drinkById(selectedDrinkId);
  $("askAiBtn").textContent = "✨ Ask AI how much of this " + drink.name.toLowerCase() + " counts";
}
function clearAiEstimate() {
  aiEstimate = null;
  creditChoice = "standard";
  $("aiResult").hidden = true;
  $("aiResult").innerHTML = "";
  $("aiStatus").textContent = "";
}

function makeBubbles() {
  const wrap = $("bubbles");
  wrap.innerHTML = "";
  for (let i = 0; i < 16; i++) {
    const b = document.createElement("span");
    b.className = "bubble";
    const size = 4 + Math.random() * 10;
    b.style.width = size + "px";
    b.style.height = size + "px";
    b.style.left = (4 + Math.random() * 90) + "%";
    b.style.animationDuration = (3.5 + Math.random() * 4) + "s";
    b.style.animationDelay = (Math.random() * 5) + "s";
    wrap.appendChild(b);
  }
}

function windowMinutes() {
  const parse = (t) => {
    const parts = String(t || "07:00").split(":");
    return (Number(parts[0]) || 0) * 60 + (Number(parts[1]) || 0);
  };
  return { wake: parse(settings.wakeTime), sleep: parse(settings.sleepTime) };
}
function paceInfo(now) {
  const total = totalForDay(currentDayKey);
  const goal = settings.goalMl;
  const { wake, sleep } = windowMinutes();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (total >= goal) return { text: "🎉 Goal reached — amazing work!", frac: 1 };
  if (nowMin < wake) return { text: "🌅 Day hasn't started yet — first sip at wake-up!", frac: 0 };
  if (nowMin >= sleep || sleep <= wake) {
    return { text: "🌙 Winding down — " + fmtAmount(goal - total) + " short of goal today.", frac: 1 };
  }
  const frac = (nowMin - wake) / (sleep - wake);
  const expected = goal * frac;
  const diff = total - expected;
  if (diff >= 100) return { text: "🚀 Ahead of pace by " + fmtAmount(diff) + " — keep cruising!", frac };
  if (diff <= -100) return { text: "🐢 Behind pace by " + fmtAmount(-diff) + " — a glass now helps.", frac };
  return { text: "✨ Right on pace. Lovely sipping!", frac };
}
function nextSipText(now) {
  if (!settings.remindersEnabled) return "Reminders are off — turn them on in the Remind tab.";
  const next = nextReminderDate(now);
  if (!next) return "";
  return "Next sip reminder around " + fmtTime(next.getTime()) + ".";
}
function currentStreak() {
  let streak = 0;
  const cursor = new Date();
  if (totalForDay(dayKey(cursor)) < settings.goalMl) cursor.setDate(cursor.getDate() - 1);
  while (totalForDay(dayKey(cursor)) >= settings.goalMl) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3650) break;
  }
  return streak;
}

function renderToday() {
  const now = new Date();
  $("todayDate").textContent = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const total = totalForDay(currentDayKey);
  const pct = settings.goalMl > 0 ? Math.min(100, Math.round(total / settings.goalMl * 100)) : 0;
  $("orbWater").style.height = pct + "%";
  $("orbPct").textContent = pct + "%";
  $("orbAmount").textContent = fmtAmount(total);
  $("orbGoal").textContent = "of " + fmtAmount(settings.goalMl);
  $("paceCoach").textContent = paceInfo(now).text;
  $("nextSip").textContent = nextSipText(now);
  $("streakCount").textContent = String(currentStreak());

  const entries = entriesForDay(currentDayKey).slice().sort((a, b) => b.ts - a.ts);
  const list = $("timeline");
  list.innerHTML = "";
  entries.forEach((entry) => {
    const drink = drinkById(entry.drinkId);
    const li = document.createElement("li");
    let sub = fmtAmount(entry.amountMl) + " · counts " + fmtAmount(entry.creditMl);
    if (entry.ai) sub += " · ✨ AI-adjusted";
    if (entry.details) sub += " · " + entry.details;
    if (entry.ai && entry.reason) sub += " — " + entry.reason;
    li.innerHTML =
      '<span class="tl-emoji">' + drink.emoji + "</span>" +
      '<span class="tl-main"><span class="tl-title">' + escapeHtml(drink.name) + "</span>" +
      '<span class="tl-sub" style="display:block">' + escapeHtml(sub) + "</span></span>" +
      '<span class="tl-time">' + escapeHtml(fmtTime(entry.ts)) + "</span>";
    list.appendChild(li);
  });
  $("timelineEmpty").hidden = entries.length > 0;
  $("undoBtn").hidden = entries.length === 0;
  updateCreditPreview();
}

function logDrink() {
  const useAi = creditChoice === "ai" && aiEstimate &&
    aiEstimate.drinkId === selectedDrinkId && aiEstimate.amountMl === selectedAmountMl;
  const entry = {
    id: Date.now() + "-" + Math.random().toString(36).slice(2, 8),
    ts: Date.now(),
    day: currentDayKey,
    drinkId: selectedDrinkId,
    amountMl: selectedAmountMl,
    creditMl: useAi ? aiEstimate.creditMl : standardCreditMl(),
    ai: !!useAi,
    reason: useAi ? aiEstimate.reason : "",
    details: $("drinkDetails").value.trim().slice(0, 140)
  };
  intake.push(entry);
  saveIntake();
  $("drinkDetails").value = "";
  clearAiEstimate();
  renderToday();
  renderHistory();
  const total = totalForDay(currentDayKey);
  if (total >= settings.goalMl) showToast("🎉 Daily goal reached!");
  else showToast("💧 Logged! " + fmtAmount(total) + " so far today.");
  if (settings.remindersEnabled) scheduleNativeReminders(false);
}
function undoLast() {
  const todays = entriesForDay(currentDayKey).sort((a, b) => b.ts - a.ts);
  if (!todays.length) return;
  intake = intake.filter((e) => e.id !== todays[0].id);
  saveIntake();
  renderToday();
  renderHistory();
  showToast("↩ Last drink removed.");
}

/* ---------- History & achievements ---------- */
function lastNDays(n) {
  const days = [];
  const cursor = new Date();
  cursor.setDate(cursor.getDate() - (n - 1));
  for (let i = 0; i < n; i++) {
    const key = dayKey(cursor);
    days.push({ key, date: new Date(cursor), total: totalForDay(key) });
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}
function renderHistory() {
  const days = lastNDays(historyRange);
  const chart = $("historyChart");
  chart.innerHTML = "";
  const max = Math.max(settings.goalMl, ...days.map((d) => d.total), 1);
  days.forEach((day, i) => {
    const col = document.createElement("div");
    col.className = "bar-col";
    const bar = document.createElement("div");
    bar.className = "bar" + (day.total >= settings.goalMl ? " goal-hit" : "");
    bar.style.height = Math.max(2, Math.round(day.total / max * 100)) + "%";
    bar.title = day.key + ": " + fmtAmount(day.total);
    const label = document.createElement("span");
    label.className = "bar-label";
    label.textContent = historyRange === 7
      ? day.date.toLocaleDateString([], { weekday: "narrow" })
      : (i % 5 === 0 || i === days.length - 1 ? String(day.date.getDate()) : "");
    col.appendChild(bar);
    col.appendChild(label);
    chart.appendChild(col);
  });
  const totals = days.map((d) => d.total);
  const avg = totals.reduce((a, b) => a + b, 0) / totals.length;
  $("statAvg").textContent = fmtAmount(avg);
  $("statBest").textContent = fmtAmount(Math.max(...totals, 0));
  $("statGoalDays").textContent = String(days.filter((d) => d.total >= settings.goalMl).length) + "/" + historyRange;
  $("statStreak").textContent = String(currentStreak()) + " 🔥";
  renderAchievements();
}
function achievementStates() {
  const allDays = {};
  intake.forEach((e) => { allDays[e.day] = (allDays[e.day] || 0) + (Number(e.creditMl) || 0); });
  const goalDays = Object.values(allDays).filter((t) => t >= settings.goalMl).length;
  const totalAll = intake.reduce((s, e) => s + (Number(e.creditMl) || 0), 0);
  const drinkTypes = new Set(intake.map((e) => e.drinkId)).size;
  const earlyBird = intake.some((e) => new Date(e.ts).getHours() < 9);
  const streak = currentStreak();
  return [
    { emoji: "💧", name: "First sip", desc: "Log your first drink", unlocked: intake.length > 0 },
    { emoji: "🎯", name: "Goal crusher", desc: "Reach your daily goal", unlocked: goalDays > 0 },
    { emoji: "🔥", name: "On a roll", desc: "3-day goal streak", unlocked: streak >= 3 },
    { emoji: "🌊", name: "Wave maker", desc: "7-day goal streak", unlocked: streak >= 7 },
    { emoji: "🏆", name: "Hydration hero", desc: "10 goal days total", unlocked: goalDays >= 10 },
    { emoji: "🪣", name: "Big splash", desc: "10 litres logged all-time", unlocked: totalAll >= 10000 },
    { emoji: "🌅", name: "Early bird", desc: "Log a drink before 9 AM", unlocked: earlyBird },
    { emoji: "🍹", name: "Variety pack", desc: "Try 5 different drinks", unlocked: drinkTypes >= 5 }
  ];
}
function renderAchievements() {
  const wrap = $("achievements");
  wrap.innerHTML = "";
  achievementStates().forEach((ach) => {
    const div = document.createElement("div");
    div.className = "achievement" + (ach.unlocked ? " unlocked" : "");
    div.innerHTML = '<span class="ach-emoji">' + ach.emoji + "</span><span>" +
      '<span class="ach-name">' + escapeHtml(ach.name) + "</span>" +
      '<span class="ach-desc" style="display:block">' + escapeHtml(ach.desc) + "</span></span>";
    wrap.appendChild(div);
  });
}

/* ---------- Reminders ---------- */
function nextReminderDate(from) {
  if (!settings.remindersEnabled) return null;
  const { wake, sleep } = windowMinutes();
  const interval = Math.max(5, Number(settings.reminderIntervalMin) || 60);
  for (let dayOffset = 0; dayOffset < 3; dayOffset++) {
    const base = new Date(from);
    base.setDate(base.getDate() + dayOffset);
    base.setHours(0, 0, 0, 0);
    for (let min = wake + interval; min < sleep; min += interval) {
      const candidate = new Date(base.getTime() + min * 60000);
      if (candidate > from) return candidate;
    }
  }
  return null;
}
function reminderDatesAhead(count) {
  const dates = [];
  let cursor = new Date();
  while (dates.length < count) {
    const next = nextReminderDate(cursor);
    if (!next) break;
    dates.push(next);
    cursor = next;
  }
  return dates;
}
function localNotificationsPlugin() {
  try {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications) {
      return window.Capacitor.Plugins.LocalNotifications;
    }
  } catch (e) { /* not running in Capacitor */ }
  return null;
}
async function scheduleNativeReminders(announce, requestPermission) {
  const plugin = localNotificationsPlugin();
  const status = $("notificationStatus");
  if (!plugin) {
    status.textContent = "In this browser preview, reminders pop up here while the app is open. " +
      "In the Android app they arrive as real phone notifications.";
    return false;
  }
  try {
    if (!settings.remindersEnabled) {
      const pending = await plugin.getPending();
      if (pending && pending.notifications && pending.notifications.length) {
        await plugin.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
      }
      status.textContent = "Phone notifications are off.";
      return true;
    }
    let perm = await plugin.checkPermissions();
    if ((!perm || perm.display !== "granted") && requestPermission) {
      perm = await plugin.requestPermissions();
    }
    if (!perm || perm.display !== "granted") {
      status.textContent = "Tap “Apply reminders” to allow phone notifications. " +
        "Until then, reminders only show inside the app.";
      return false;
    }
    const pending = await plugin.getPending();
    if (pending && pending.notifications && pending.notifications.length) {
      await plugin.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    }
    const dates = reminderDatesAhead(48);
    const messages = [
      "Time for a sip of water 💧",
      "Your body would love a drink right now 💦",
      "Small sip, big energy — drink up! ✨",
      "Hydration check! Grab some water 🌊"
    ];
    await plugin.schedule({
      notifications: dates.map((date, i) => ({
        id: 1000 + i,
        title: "Crystal Water Reminder",
        body: messages[i % messages.length],
        schedule: { at: date, allowWhileIdle: true },
        extra: { kind: "sip-reminder" }
      }))
    });
    status.textContent = "✅ Phone notifications scheduled (" + dates.length +
      " upcoming, inside your wake window only). Next: " +
      (dates.length ? fmtTime(dates[0].getTime()) : "—") + ".";
    if (announce) showToast("⏰ Reminders scheduled!");
    return true;
  } catch (err) {
    status.textContent = "Couldn't schedule phone notifications (" +
      escapeHtml(err && err.message ? err.message : "unknown error") +
      "). In-app reminders still work while the app is open.";
    return false;
  }
}
function renderReminderInfo() {
  const next = nextReminderDate(new Date());
  $("nextReminderInfo").textContent = settings.remindersEnabled
    ? (next ? "Next reminder: " + next.toLocaleDateString([], { weekday: "short" }) + " " + fmtTime(next.getTime()) + "." : "")
    : "Reminders are off.";
}
function playChime() {
  if (!settings.chimeEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + i * 0.18 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.55);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.6);
    });
  } catch (e) { /* audio unavailable */ }
}
function checkInAppReminder() {
  if (!settings.remindersEnabled) return;
  const now = new Date();
  const { wake, sleep } = windowMinutes();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (nowMin < wake || nowMin >= sleep) return;
  const intervalMs = Math.max(5, Number(settings.reminderIntervalMin) || 60) * 60000;
  const lastDrinkTs = intake.length ? Math.max(...intake.map((e) => e.ts)) : 0;
  const anchor = Math.max(settings.lastReminderAt || 0, lastDrinkTs);
  if (anchor && now.getTime() - anchor < intervalMs) return;
  if (!anchor) { settings.lastReminderAt = now.getTime(); saveSettings(); return; }
  settings.lastReminderAt = now.getTime();
  saveSettings();
  $("reminderBannerText").textContent =
    "You've had " + fmtAmount(totalForDay(currentDayKey)) + " of " + fmtAmount(settings.goalMl) + " today.";
  $("reminderBanner").hidden = false;
  playChime();
  renderToday();
}

/* ---------- AI hydration (user's own Gemini key, device-only) ---------- */
function getApiKey() {
  try { return (localStorage.getItem(API_KEY_KEY) || "").trim(); } catch (e) { return ""; }
}
function maskKey(key) {
  if (key.length <= 8) return "••••••••";
  return key.slice(0, 4) + "••••••••" + key.slice(-4);
}
function renderApiKeyState() {
  const key = getApiKey();
  $("apiKeySaved").hidden = !key;
  $("apiKeyForm").hidden = !!key;
  if (key) $("apiKeyMasked").textContent = maskKey(key);
  $("apiKeyShowBtn").textContent = "Show";
}
async function callGemini(prompt) {
  const key = getApiKey();
  if (!key) throw new Error("no-key");
  const model = (settings.geminiModel || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent";
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json" }
    })
  });
  if (!response.ok) {
    let detail = "";
    try {
      const errBody = await response.json();
      detail = errBody && errBody.error && errBody.error.message ? errBody.error.message : "";
    } catch (e) { /* non-JSON error */ }
    throw new Error("Gemini request failed (" + response.status + ")" + (detail ? ": " + detail : ""));
  }
  const data = await response.json();
  const parts = data && data.candidates && data.candidates[0] &&
    data.candidates[0].content && data.candidates[0].content.parts;
  const text = Array.isArray(parts) ? parts.map((p) => p.text || "").join("") : "";
  if (!text) throw new Error("Gemini returned an empty answer.");
  return text;
}
function parseAiJson(text) {
  const cleaned = text.replace(/```json|```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("Couldn't understand the AI answer.");
  return JSON.parse(cleaned.slice(start, end + 1));
}
async function askAi() {
  const status = $("aiStatus");
  const drink = drinkById(selectedDrinkId);
  const details = $("drinkDetails").value.trim().slice(0, 140);
  if (!getApiKey()) {
    status.textContent = "Add your free Google AI Studio key in the You tab first — " +
      "the standard credit (" + fmtAmount(standardCreditMl()) + ") still works without it.";
    switchTab("you");
    setTimeout(() => $("aiSection").scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    return;
  }
  const btn = $("askAiBtn");
  btn.disabled = true;
  btn.textContent = "✨ Asking Gemini…";
  status.textContent = "";
  try {
    const prompt =
      "You are a hydration expert. Estimate how much of this drink effectively counts " +
      "toward daily water hydration, considering its water content and anything that " +
      "reduces or improves hydration (sugar, caffeine, alcohol, electrolytes, pulp/fibre).\n" +
      "Drink: " + drink.name + "\nAmount: " + selectedAmountMl + " ml\n" +
      (details ? "Details: " + details + "\n" : "") +
      "Reply with ONLY a JSON object, no markdown: " +
      '{"effectiveMl": <number between 0 and ' + Math.round(selectedAmountMl * 1.1) +
      '>, "reason": "<one short friendly sentence explaining the estimate>"}';
    const parsed = parseAiJson(await callGemini(prompt));
    const effective = Math.round(Number(parsed.effectiveMl));
    if (!Number.isFinite(effective) || effective < 0) throw new Error("Couldn't understand the AI answer.");
    aiEstimate = {
      creditMl: Math.min(effective, Math.round(selectedAmountMl * 1.1)),
      reason: String(parsed.reason || "").slice(0, 220),
      drinkId: selectedDrinkId,
      amountMl: selectedAmountMl,
      details
    };
    creditChoice = "ai";
    renderAiResult();
    status.textContent = "Pick which credit to log, then tap Drink!";
  } catch (err) {
    aiEstimate = null;
    creditChoice = "standard";
    $("aiResult").hidden = true;
    const offline = !navigator.onLine;
    status.textContent = (offline
      ? "Couldn't reach Gemini — you may be offline. "
      : "AI estimate unavailable: " + (err && err.message ? err.message : "unknown error") + " ") +
      "Standard credit: " + fmtAmount(standardCreditMl()) + ".";
  } finally {
    btn.disabled = false;
    updateAskAiLabel();
  }
}
function renderAiResult() {
  const wrap = $("aiResult");
  if (!aiEstimate) { wrap.hidden = true; wrap.innerHTML = ""; return; }
  wrap.hidden = false;
  wrap.innerHTML = "";
  const makeChoice = (choice, title, valueMl, reason) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "credit-choice" + (creditChoice === choice ? " selected" : "");
    btn.innerHTML = '<span class="cc-title">' + escapeHtml(title) + "</span>" +
      '<span class="cc-value" style="display:block">' + escapeHtml(fmtAmount(valueMl)) + "</span>" +
      '<span class="cc-reason">' + escapeHtml(reason) + "</span>";
    btn.addEventListener("click", () => { creditChoice = choice; renderAiResult(); });
    return btn;
  };
  wrap.appendChild(makeChoice("ai", "✨ AI credit", aiEstimate.creditMl, aiEstimate.reason || "Gemini's estimate."));
  wrap.appendChild(makeChoice("standard", "Standard credit", standardCreditMl(),
    drinkById(selectedDrinkId).name + " counts " + Math.round(drinkById(selectedDrinkId).credit * 100) + "% by default."));
}
async function testApiKey() {
  const status = $("apiKeyStatus");
  status.textContent = "Testing key…";
  try {
    await callGemini('Reply with ONLY this JSON: {"ok": true}');
    status.textContent = "✅ Key works! AI hydration is ready.";
  } catch (err) {
    status.textContent = "❌ Key test failed: " + (err && err.message ? err.message : "unknown error");
  }
}

/* ---------- Goal calculator ---------- */
function suggestedGoalMl() {
  const weight = Math.max(20, Math.min(300, Number(settings.weightKg) || 70));
  const bonus = { sedentary: 0, light: 250, active: 600, athlete: 1000 }[settings.activity] || 0;
  return Math.round((weight * 33 + bonus) / 50) * 50;
}
function renderGoalSuggestion() {
  $("goalSuggestion").textContent =
    "Suggested for " + settings.weightKg + " kg, " + settings.activity + " activity: " +
    fmtAmount(suggestedGoalMl()) + " per day.";
}

/* ---------- Navigation ---------- */
const TAB_ORDER = ["today", "history", "remind", "you"];
function switchTab(tab) {
  const index = Math.max(0, TAB_ORDER.indexOf(tab));
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === "tab-" + tab);
  });
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  // Pill is width: calc((100% - 12px) / 4) at left: 6px (nav padding),
  // so translating by its own width per tab keeps it evenly inset everywhere.
  $("navPill").style.transform = "translateX(" + (index * 100) + "%)";
  if (tab === "history") renderHistory();
  if (tab === "remind") renderReminderInfo();
  window.scrollTo({ top: 0 });
}

/* ---------- Wiring ---------- */
function syncSettingsInputs() {
  $("remindersEnabled").checked = !!settings.remindersEnabled;
  $("reminderInterval").value = String(settings.reminderIntervalMin);
  $("wakeTime").value = settings.wakeTime;
  $("sleepTime").value = settings.sleepTime;
  $("chimeEnabled").checked = !!settings.chimeEnabled;
  $("weightKg").value = settings.weightKg;
  $("activityLevel").value = settings.activity;
  $("goalMl").value = settings.goalMl;
  $("glassClarity").value = settings.glassClarity;
  $("glassBlur").value = settings.glassBlur;
  $("glassOutlines").checked = !!settings.glassOutlines;
  $("alwaysBlur").checked = !!settings.alwaysBlur;
  $("uiSize").value = settings.uiSize;
  $("geminiModel").value = settings.geminiModel || DEFAULT_MODEL;
  $("unitsMl").classList.toggle("active", settings.units === "ml");
  $("unitsOz").classList.toggle("active", settings.units === "oz");
}
function refreshAll() {
  applyAppearance();
  buildQuickAmounts();
  renderToday();
  renderHistory();
  renderReminderInfo();
  renderGoalSuggestion();
}
function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  $("amountSlider").addEventListener("input", (e) => setAmount(Number(e.target.value)));
  $("drinkDetails").addEventListener("input", clearAiEstimate);
  $("askAiBtn").addEventListener("click", askAi);
  $("logBtn").addEventListener("click", logDrink);
  $("undoBtn").addEventListener("click", undoLast);
  $("range7").addEventListener("click", () => setHistoryRange(7));
  $("range30").addEventListener("click", () => setHistoryRange(30));

  const reminderChanged = () => {
    settings.remindersEnabled = $("remindersEnabled").checked;
    settings.reminderIntervalMin = Number($("reminderInterval").value) || 60;
    settings.wakeTime = $("wakeTime").value || "07:00";
    settings.sleepTime = $("sleepTime").value || "22:00";
    settings.chimeEnabled = $("chimeEnabled").checked;
    saveSettings();
    renderReminderInfo();
    renderToday();
  };
  ["remindersEnabled", "reminderInterval", "wakeTime", "sleepTime", "chimeEnabled"].forEach((id) => {
    $(id).addEventListener("change", reminderChanged);
  });
  $("applyRemindersBtn").addEventListener("click", () => scheduleNativeReminders(true, true));
  $("reminderBannerClose").addEventListener("click", () => { $("reminderBanner").hidden = true; });
  $("reminderBannerLog").addEventListener("click", () => {
    $("reminderBanner").hidden = true;
    selectedDrinkId = "water";
    buildDrinks();
    switchTab("today");
  });

  $("weightKg").addEventListener("change", () => {
    settings.weightKg = Math.max(20, Math.min(300, Number($("weightKg").value) || 70));
    $("weightKg").value = settings.weightKg;
    saveSettings(); renderGoalSuggestion();
  });
  $("activityLevel").addEventListener("change", () => {
    settings.activity = $("activityLevel").value;
    saveSettings(); renderGoalSuggestion();
  });
  $("useSuggestedGoalBtn").addEventListener("click", () => {
    settings.goalMl = suggestedGoalMl();
    $("goalMl").value = settings.goalMl;
    saveSettings(); refreshAll();
    showToast("🎯 Goal set to " + fmtAmount(settings.goalMl));
  });
  $("goalMl").addEventListener("change", () => {
    settings.goalMl = Math.max(500, Math.min(8000, Number($("goalMl").value) || 2500));
    $("goalMl").value = settings.goalMl;
    saveSettings(); refreshAll();
  });
  $("unitsMl").addEventListener("click", () => { settings.units = "ml"; saveSettings(); syncSettingsInputs(); refreshAll(); });
  $("unitsOz").addEventListener("click", () => { settings.units = "oz"; saveSettings(); syncSettingsInputs(); refreshAll(); });

  document.querySelectorAll("#themeControl .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => { settings.theme = btn.dataset.themeChoice; saveSettings(); applyAppearance(); });
  });
  document.querySelectorAll("#animControl .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => { settings.animationSpeed = btn.dataset.animChoice; saveSettings(); applyAppearance(); });
  });
  $("glassClarity").addEventListener("input", (e) => { settings.glassClarity = Number(e.target.value); saveSettings(); applyAppearance(); });
  $("glassBlur").addEventListener("input", (e) => { settings.glassBlur = Number(e.target.value); saveSettings(); applyAppearance(); });
  $("glassOutlines").addEventListener("change", (e) => { settings.glassOutlines = e.target.checked; saveSettings(); applyAppearance(); });
  $("alwaysBlur").addEventListener("change", (e) => { settings.alwaysBlur = e.target.checked; saveSettings(); applyAppearance(); });
  $("uiSize").addEventListener("input", (e) => { settings.uiSize = Number(e.target.value); saveSettings(); applyAppearance(); });
  if (window.matchMedia) {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyAppearance);
  }

  $("apiKeySaveBtn").addEventListener("click", () => {
    const value = $("apiKeyInput").value.trim();
    if (!value) { $("apiKeyStatus").textContent = "Paste a key first."; return; }
    try { localStorage.setItem(API_KEY_KEY, value); } catch (e) { /* ignore */ }
    $("apiKeyInput").value = "";
    $("apiKeyStatus").textContent = "Saved on this device only. Tap Test to check it.";
    renderApiKeyState();
  });
  $("apiKeyTestBtn").addEventListener("click", testApiKey);
  $("apiKeyShowBtn").addEventListener("click", () => {
    const showing = $("apiKeyShowBtn").textContent === "Hide";
    $("apiKeyMasked").textContent = showing ? maskKey(getApiKey()) : getApiKey();
    $("apiKeyShowBtn").textContent = showing ? "Show" : "Hide";
  });
  $("apiKeyReplaceBtn").addEventListener("click", () => {
    $("apiKeySaved").hidden = true;
    $("apiKeyForm").hidden = false;
    $("apiKeyInput").focus();
  });
  $("apiKeyRemoveBtn").addEventListener("click", () => {
    try { localStorage.removeItem(API_KEY_KEY); } catch (e) { /* ignore */ }
    $("apiKeyStatus").textContent = "Key removed from this device.";
    renderApiKeyState();
  });
  $("geminiModel").addEventListener("change", () => {
    settings.geminiModel = $("geminiModel").value.trim() || DEFAULT_MODEL;
    $("geminiModel").value = settings.geminiModel;
    saveSettings();
  });
}
function setHistoryRange(range) {
  historyRange = range;
  $("range7").classList.toggle("active", range === 7);
  $("range30").classList.toggle("active", range === 30);
  renderHistory();
}

/* ---------- Init + day rollover ---------- */
function init() {
  buildPalettes();
  buildDrinks();
  makeBubbles();
  syncSettingsInputs();
  bindEvents();
  renderApiKeyState();
  refreshAll();
  switchTab("today");
  setAmount(selectedAmountMl);
  scheduleNativeReminders(false);
  setInterval(() => {
    const key = dayKey(new Date());
    if (key !== currentDayKey) {
      currentDayKey = key;
      clearAiEstimate();
      refreshAll();
      if (settings.remindersEnabled) scheduleNativeReminders(false);
    }
    checkInAppReminder();
    renderToday();
  }, 30000);
}
document.addEventListener("DOMContentLoaded", init);
