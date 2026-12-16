// Due dates: helpers and the date picker popup (used by tickets, To Do, the Home capture bar and the calendar).
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ due dates ============
// A due date is "YYYY-MM-DD", or "YYYY-MM-DDTHH:MM" when it has a time. Notes have none.
const pad2 = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayStr = () => ymd(new Date());
const dueDate = (v) => v.slice(0, 10);
const dueTime = (v) => v.length > 10 ? v.slice(11, 16) : "";
const dateOf = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const addDays = (s, n) => { const d = dateOf(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 864e5);
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// "Today", "Tomorrow", "Wed 17" (this week), "Jan 4", "Jan 4, 2027" — plus the time when it has one
function dueLabel(v) {
  const d = dueDate(v), n = daysBetween(todayStr(), d), dt = dateOf(d);
  let s = n === 0 ? "Today" : n === 1 ? "Tomorrow" : n > 1 && n < 7 ? `${DOW[dt.getDay()]} ${dt.getDate()}`
    : `${MONTHS[dt.getMonth()].slice(0, 3)} ${dt.getDate()}${dt.getFullYear() !== new Date().getFullYear() ? ", " + dt.getFullYear() : ""}`;
  return dueTime(v) ? `${s} ${dueTime(v)}` : s;
}
// "over" (before today, or today but the time has passed), "today", or ""
function dueState(v) {
  const d = dueDate(v), t = todayStr();
  if (d < t) return "over";
  if (d > t) return "";
  const time = dueTime(v), nowT = `${pad2(new Date().getHours())}:${pad2(new Date().getMinutes())}`;
  return time && time < nowT ? "over" : "today";
}
const CAL_SVG = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>`;
// the button that opens the picker; `what` says whose date it is: "ticket:12", "todo:abc", "cap"
const dueBtn = (what, v) => `<button type="button" class="due ${v ? dueState(v) : "none"}" data-duepick="${esc(what)}"
  title="${v ? "Change the date" : "Set a date"}">${CAL_SVG}<span>${v ? esc(dueLabel(v)) : "Date"}</span></button>`;
const dueChip = (v) => `<span class="duechip ${dueState(v)}" title="Due ${esc(v.replace("T", " "))}">${CAL_SVG}${esc(dueLabel(v))}</span>`;

// ---- the picker: a month grid with Today / Clear and an optional time ----
const dp = { el: null, anchor: null, onPick: null, y: 0, m: 0, sel: "", time: "" };

function openDatePicker(anchor, value, onPick) {
  closeDatePicker();
  const base = value ? dateOf(dueDate(value)) : new Date();
  Object.assign(dp, { anchor, onPick, y: base.getFullYear(), m: base.getMonth(), sel: value ? dueDate(value) : "", time: value ? dueTime(value) : "" });
  dp.el = document.createElement("div");
  dp.el.className = "dp"; dp.el.setAttribute("role", "dialog"); dp.el.setAttribute("aria-label", "Pick a date");
  document.body.appendChild(dp.el);
  drawPicker();
  placePicker();
}
function closeDatePicker() { dp.el?.remove(); dp.el = null; }
function placePicker() {
  const r = dp.anchor.getBoundingClientRect(), w = dp.el.offsetWidth, h = dp.el.offsetHeight;
  const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
  let top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
  dp.el.style.left = left + "px"; dp.el.style.top = top + "px";
}
function drawPicker() {
  const first = new Date(dp.y, dp.m, 1).getDay(), t = todayStr();
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(dp.y, dp.m, 1 - first + i), s = ymd(d);
    return `<button type="button" class="dp-d ${d.getMonth() !== dp.m ? "out" : ""} ${s === t ? "today" : ""} ${s === dp.sel ? "sel" : ""}" data-dpd="${s}">${d.getDate()}</button>`; });
  dp.el.innerHTML = `
    <div class="dp-head"><button type="button" data-dpnav="-1" aria-label="Previous month">‹</button>
      <b>${MONTHS[dp.m]} ${dp.y}</b><button type="button" data-dpnav="1" aria-label="Next month">›</button></div>
    <div class="dp-grid">${DOW.map((d) => `<span class="dp-w">${d[0]}</span>`).join("")}${cells.join("")}</div>
    <div class="dp-foot"><label class="dp-time">Time <input type="time" id="dpTime" value="${esc(dp.time)}"></label>
      <button type="button" data-dptoday>Today</button><button type="button" class="danger" data-dpclear>Clear</button></div>`;
}
const dpValue = () => dp.sel ? dp.sel + (dp.time ? "T" + dp.time : "") : null;
function dpPick(value) { const f = dp.onPick; f?.(value); }

// the popup stops its own clicks so the rest of the app (an open to-do edit, the ticket modal) doesn't react to them
document.addEventListener("click", (e) => {
  const open = e.target.closest("[data-duepick]");
  if (open) { e.preventDefault(); const what = open.dataset.duepick;
    if (dp.el && dp.anchor === open) { closeDatePicker(); return; }
    duePickFor(what, open); return; }
  if (!dp.el || !dp.el.contains(e.target)) return;
  e.stopPropagation();
  const t = e.target;
  const nav = t.closest("[data-dpnav]");
  if (nav) { dp.m += +nav.dataset.dpnav; if (dp.m < 0) { dp.m = 11; dp.y--; } if (dp.m > 11) { dp.m = 0; dp.y++; } drawPicker(); placePicker(); return; }
  const day = t.closest("[data-dpd]");
  if (day) { dp.sel = day.dataset.dpd; const v = dpValue(); closeDatePicker(); dpPick(v); return; }
  if (t.closest("[data-dptoday]")) { dp.sel = todayStr(); const v = dpValue(); closeDatePicker(); dpPick(v); return; }
  if (t.closest("[data-dpclear]")) { closeDatePicker(); dpPick(null); }
}, true);
document.addEventListener("change", (e) => {
  if (e.target.id !== "dpTime" || !dp.el) return;
  dp.time = e.target.value;
  if (dp.sel) { dpPick(dpValue()); }
});
document.addEventListener("pointerdown", (e) => {
  if (dp.el && !dp.el.contains(e.target) && !e.target.closest("[data-duepick]")) closeDatePicker();
}, true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && dp.el) { e.stopPropagation(); closeDatePicker(); }
}, true);
addEventListener("resize", closeDatePicker);

// open the picker for one thing and save what is picked
function duePickFor(what, anchor) {
  const [kind, id] = what.split(":");
  if (kind === "ticket") {
    const t = byId(+id); if (!t) return;
    openDatePicker(anchor, t.due || null, (v) => { update(t.id, { due: v }, v ? `due ${dueLabel(v)}` : "due cleared"); if (state.openId != null) renderModal(); });
  } else if (kind === "todo") {
    const x = td.data?.items.find((i) => i.id === id); if (!x) return;
    openDatePicker(anchor, x.due || null, (v) => { tdOp({ kind: "set", id, patch: { due: v } }, v ? `due ${dueLabel(v)}` : `clear date of ${x.text}`); });
  } else if (kind === "cap") {
    openDatePicker(anchor, home.cap.due, (v) => { home.cap.due = v; const b = $('[data-duepick="cap"]'); if (b) b.outerHTML = dueBtn("cap", v); });
  }
}
