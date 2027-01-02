// Home: the dashboard that leads to every section. More widgets go here later.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ home (dashboard) ============
const svg = (body) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  home: svg(`<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>`),
  wiki: svg(`<path d="M12 6c-2-1.5-5-2-9-1.5v14c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5v-14c-4-.5-7 0-9 1.5z"/><path d="M12 6v14"/>`),
  todo: svg(`<rect x="3" y="4" width="5" height="5" rx="1"/><path d="M4.5 6.5l1 1 2-2"/><path d="M11 6.5h10"/>
    <rect x="3" y="14" width="5" height="5" rx="1"/><path d="M11 16.5h10"/>`),
  tickets: svg(`<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="6" rx="1"/>`),
  notes: svg(`<path d="M5 3h14v11l-7 7H5z"/><path d="M12 21v-7h7"/><path d="M8 8h8M8 12h4"/>`),
  devlog: svg(`<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M10 13.5l4 2-4 2z"/>`),
  whiteboard: svg(`<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21l2-4M16 21l-2-4"/><path d="M7 13c2-4 3 1 5-2s3 0 5-2"/>`),
  apps: svg(`<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
    <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>`),
};
const SECTION_NAME = { home: "David's", todo: "To Do", tickets: "Tickets", notes: "Notes", whiteboard: "Whiteboard", devlog: "Devlog", wiki: "Wiki", apps: "Apps" };

// capture bar state: kind of thing, its date, and the half-typed text (kept across re-renders)
const home = { capType: localStorage.getItem("home.capType") || "todo", cap: { due: null }, text: "" };
const CAP_NAMES = { todo: "Add something to do…", ticket: "Add a ticket…", note: "Jot a note…" };

function greeting() {
  const h = new Date().getHours(), part = h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
  return `Good ${part}, David`;
}

const clockText = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const dateText = () => new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
// the device's own clock, no network; only these two texts change, so nothing being typed is touched
setInterval(() => { const t = $("#homeTime"); if (!t) return;
  if (t.textContent !== clockText()) t.textContent = clockText();
  if ($("#homeDate").textContent !== dateText()) $("#homeDate").textContent = dateText(); }, 1000);

function renderHome(main) {
  if (!td.data && !td.busy) td.refresh();
  if (!nt.data && !nt.busy) nt.refresh();
  const focus = document.activeElement?.id === "capText";
  const tiles = ["todo", "notes", "tickets", "devlog", "wiki", "apps"];
  const t = todayStr(), end = addDays(t, 14);
  const soon = dueItems().filter((it) => !it.done && dueDate(it.due) <= end);
  const row = (it) => dueRow(it, dueLabel(it.due));
  main.innerHTML = `<div class="home">
    <div class="home-greet"><h2>${greeting()}</h2><div class="home-clock"><b id="homeTime">${clockText()}</b><span id="homeDate">${dateText()}</span></div></div>
    <form class="cap" id="capForm">
      <div class="seg" id="capType">${[["todo", "To do"], ["ticket", "Ticket"], ["note", "Note"]].map(([k, l]) =>
        `<button type="button" data-capty="${k}" class="${home.capType === k ? "on" : ""}">${l}</button>`).join("")}</div>
      <input type="text" id="capText" value="${esc(home.text)}" placeholder="${CAP_NAMES[home.capType]}" autocomplete="off" enterkeyhint="done">
      ${home.capType === "todo" ? dueBtn("cap", home.cap.due) : ""}
      <button class="primary">Add</button>
    </form>
    <section class="up-panel" id="upPanel" title="Open the calendar">
      <div class="up-head"><span>Upcoming</span><span class="up-open">${CAL_SVG}Calendar</span></div>
      ${soon.map(row).join("")}
    </section>
    <div class="home-tiles">${tiles.map((s) => `
      <button class="home-tile" data-go="${s}" data-s="${s}">
        <span class="ic">${ICONS[s]}</span>
        <b>${SECTION_NAME[s]}</b>
      </button>`).join("")}</div>
  </div>`;
  if (focus) { const i = $("#capText"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

document.addEventListener("input", (e) => { if (e.target.id === "capText") home.text = e.target.value; });
document.addEventListener("click", (e) => {
  const ty = e.target.closest("[data-capty]");
  if (ty) { home.capType = ty.dataset.capty; localStorage.setItem("home.capType", home.capType); render(); $("#capText")?.focus(); return; }
  const todo = e.target.closest("[data-uptodo]");
  if (todo) { closeCalendar(); td.editing = todo.dataset.uptodo; goSection("todo"); return; }
  const panel = e.target.closest("#upPanel");
  if (panel && !e.target.closest(".up-row")) openCalendar();
});
document.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".up-row")) { e.preventDefault(); e.target.click(); }
});
document.addEventListener("submit", (e) => {
  if (e.target.id !== "capForm") return;
  e.preventDefault();
  const text = home.text.trim(); if (!text) { $("#capText").focus(); return; }
  const kind = home.capType;
  if (kind === "ticket" ? !tk.data : kind === "todo" ? !td.data : !nt.data) { showToast("Still loading — try again in a moment"); return; }
  const due = kind === "todo" ? home.cap.due : null;
  home.text = ""; if (kind === "todo") home.cap.due = null;
  if (kind === "todo") tdAdd(text, null, due);
  else if (kind === "ticket") createTicket({ type: "task", title: text });
  else ntOp({ kind: "add", note: { id: uid(), title: "", text, color: "", pinned: false, archived: false, created: now(), updated: now() } }, `add ${ntName("", text)}`);
  $("#capText")?.focus();
});

// open a section the way its old tab did: Tickets goes back to the last board/epics/archive view
function goSection(s) {
  closeCalendar();
  if (s === "apps") { apps.open = null; appsRefresh(); }
  if (s === "whiteboard") { apps.open = "whiteboard"; localStorage.setItem("apps.open", "whiteboard"); appsRefresh(); setView("apps"); return; } // an app with its own link (old phone widgets use it)
  if (s === "todo") td.refresh();
  if (s === "devlog") dlRefresh();
  if (s === "notes") nt.refresh();
  if (s === "wiki") wk.refresh();
  setView(s === "tickets" ? state.ticketView : s);
}
document.addEventListener("click", (e) => { const g = e.target.closest("[data-go]"); if (g) goSection(g.dataset.go); });
