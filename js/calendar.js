// The calendar overlay on Home: every dated ticket and to-do, with a quick add for the selected day.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ calendar ============
const cal = { open: false, y: 0, m: 0, sel: "", type: localStorage.getItem("cal.type") || "todo", text: "" };

// everything with a due date (not archived), earliest first. Epics and notes have none.
function dueItems() {
  const out = [];
  tickets().forEach((t) => { if (t.due && !t.archived && t.type !== "epic")
    out.push({ kind: "ticket", id: t.id, title: t.title, due: t.due, done: t.status === "resolved", src: `Ticket #${t.id}` }); });
  td.data?.items.forEach((x) => { if (x.due) out.push({ kind: "todo", id: x.id, title: x.text, due: x.due, done: !!x.done, src: "To do" }); });
  return out.sort((a, b) => a.due.localeCompare(b.due));
}
// a row for one item: tickets open their modal (data-open), to-dos open in To Do (data-uptodo)
const dueRow = (it, label) => `<div class="up-row ${it.done ? "done" : dueState(it.due)}" tabindex="0" role="button"
  ${it.kind === "ticket" ? `data-open="${it.id}"` : `data-uptodo="${esc(it.id)}"`}>
  <span class="d">${esc(label)}</span><span class="t">${esc(it.title)}</span><span class="src">${esc(it.src)}</span></div>`;

function openCalendar() {
  const d = new Date();
  Object.assign(cal, { open: true, y: d.getFullYear(), m: d.getMonth(), sel: todayStr() });
  renderCalendar();
}
function closeCalendar() { cal.open = false; $("#calRoot").innerHTML = ""; }

function renderCalendar() {
  const root = $("#calRoot");
  if (!cal.open) { root.innerHTML = ""; return; }
  const focus = document.activeElement?.id === "calText", items = dueItems(), by = {};
  items.forEach((it) => (by[dueDate(it.due)] ||= []).push(it));
  const first = new Date(cal.y, cal.m, 1).getDay(), t = todayStr();
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(cal.y, cal.m, 1 - first + i), s = ymd(d), list = by[s] || [];
    return `<button type="button" class="cal-cell ${d.getMonth() !== cal.m ? "out" : ""} ${s === t ? "today" : ""} ${s === cal.sel ? "sel" : ""}"
      data-cd="${s}" aria-label="${s}, ${list.length} item${list.length === 1 ? "" : "s"}"><span class="num">${d.getDate()}</span>
      <span class="dots">${list.slice(0, 3).map((it) => `<i class="${it.done ? "done" : dueState(it.due)}"></i>`).join("")}${list.length > 3 ? `<small>+${list.length - 3}</small>` : ""}</span></button>`; });
  const day = by[cal.sel] || [], dt = dateOf(cal.sel);
  root.innerHTML = `<div class="scrim cal-scrim" id="calScrim"><div class="modal cal" role="dialog" aria-label="Calendar">
    <div class="cal-head"><button type="button" data-calnav="-1" aria-label="Previous month">‹</button>
      <h3>${MONTHS[cal.m]} ${cal.y}</h3><button type="button" data-calnav="1" aria-label="Next month">›</button>
      <button type="button" data-caltoday>Today</button><div class="spacer"></div><button type="button" id="calClose" title="Close (Esc)">✕</button></div>
    <div class="cal-grid">${DOW.map((d) => `<span class="cal-w">${d}</span>`).join("")}${cells.join("")}</div>
    <div class="cal-day"><h4>${DOW[dt.getDay()]}, ${MONTHS[dt.getMonth()].slice(0, 3)} ${dt.getDate()}${cal.sel === t ? " · Today" : ""}</h4>
      ${day.map((it) => dueRow(it, dueTime(it.due) || "All day")).join("") || `<div class="empty">Nothing on this day.</div>`}
      <form class="cap cal-add" id="calAdd">
        <div class="seg" id="calType"><button type="button" data-cty="todo" class="${cal.type === "todo" ? "on" : ""}">To do</button><button type="button" data-cty="ticket" class="${cal.type === "ticket" ? "on" : ""}">Ticket</button></div>
        <input type="text" id="calText" value="${esc(cal.text)}" placeholder="Add for this day…" autocomplete="off" enterkeyhint="done">
        <button class="primary">Add</button></form></div>
  </div></div>`;
  if (focus) { const i = $("#calText"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

document.addEventListener("click", (e) => {
  if (!cal.open) return;
  const t = e.target;
  if (t.id === "calScrim" || t.closest("#calClose")) { closeCalendar(); return; }
  const nav = t.closest("[data-calnav]");
  if (nav) { cal.m += +nav.dataset.calnav; if (cal.m < 0) { cal.m = 11; cal.y--; } if (cal.m > 11) { cal.m = 0; cal.y++; } renderCalendar(); return; }
  if (t.closest("[data-caltoday]")) { const d = new Date(); Object.assign(cal, { y: d.getFullYear(), m: d.getMonth(), sel: todayStr() }); renderCalendar(); return; }
  const cd = t.closest("[data-cd]");
  if (cd) { cal.sel = cd.dataset.cd; const d = dateOf(cal.sel); cal.y = d.getFullYear(); cal.m = d.getMonth(); renderCalendar(); return; }
  const ty = t.closest("[data-cty]");
  if (ty) { cal.type = ty.dataset.cty; localStorage.setItem("cal.type", cal.type); renderCalendar(); }
});
document.addEventListener("input", (e) => { if (e.target.id === "calText") cal.text = e.target.value; });
document.addEventListener("submit", (e) => {
  if (e.target.id !== "calAdd") return;
  e.preventDefault();
  const text = cal.text.trim(); if (!text) { $("#calText").focus(); return; }
  if (cal.type === "ticket" ? !tk.data : !td.data) { showToast("Still loading — try again in a moment"); return; }
  cal.text = "";
  if (cal.type === "ticket") createTicket({ type: "task", title: text, due: cal.sel });
  else tdAdd(text, null, cal.sel);
  renderCalendar(); $("#calText")?.focus();
});
