// Wiring: navigation, global keys, polling, start-up. Loaded last.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ wiring ============
function setView(view) {
  if (state.view === "wiki") wkDone();
  if (view !== state.view) { state.selecting = false; state.sel.clear(); }
  state.view = view;
  if (!SECTIONS.includes(view)) { state.ticketView = view; localStorage.setItem("tickets.ticketView", view); }
  localStorage.setItem("tickets.view", view);
  render();
}
$("#nav").onclick = (e) => {
  const b = e.target.closest("[data-view]"); if (!b) return;
  setView(b.dataset.view);
};
$("#homeBtn").onclick = () => goSection("home");
$("#dlNav").onclick = (e) => {
  const b = e.target.closest("[data-dlpage]"); if (!b) return;
  dl.page = b.dataset.dlpage; localStorage.setItem("devlog.page", dl.page); render();
};
$("#ntNav").onclick = (e) => {
  const b = e.target.closest("[data-ntpage]"); if (!b) return;
  nt.archive = b.dataset.ntpage === "archive"; localStorage.setItem("notes.page", b.dataset.ntpage); render();
};
$("#epicFilter").onchange = (e) => setFilter("epic", e.target.value);
$("#q").addEventListener("input", (e) => setFilter("q", e.target.value));
$("#q").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (e.target.value) { e.target.value = ""; setFilter("q", ""); } else e.target.blur(); }
  if (e.key === "Enter") e.target.blur();  // closes the phone keyboard
});
$("#qClear").onclick = () => { $("#q").value = ""; setFilter("q", ""); $("#q").focus(); };
$("#fType").onchange = (e) => setFilter("fType", e.target.value);
$("#fPrio").onchange = (e) => setFilter("fPrio", e.target.value);
$("#fToggle").onclick = () => { state.filtersOpen = !state.filtersOpen; renderFilters(); };
$("#fReset").onclick = resetFilters;
document.addEventListener("click", (e) => { if (e.target.closest("[data-freset]")) resetFilters(); });
$("#settingsBtn").onclick = openSettings;
document.addEventListener("click", (e) => {
  const o = e.target.closest("[data-open]");
  if (o && !e.target.closest("[data-restore],[data-delete],[data-fold]")) { if (state.openId != null) commitText(); openTicket(+o.dataset.open); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.drag) { endDrag(false); return; }
  // cards are focusable: Enter or Space opens one
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("#main .card")) { e.preventDefault(); e.target.click(); return; }
  if (e.key === "Escape" && $("#modalRoot").innerHTML) { state.openId != null ? closeModal() : ($("#modalRoot").innerHTML = ""); return; }
  if (e.key === "Escape" && cal.open) { closeCalendar(); return; }
  if (e.key === "Escape" && state.selecting) { e.preventDefault(); stopSelect(); return; }
  // Ctrl/Cmd+Z undoes the last change in this section: tickets or To Do (text boxes keep their own undo)
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z"
      && !e.target.matches?.("textarea, input:not([type=checkbox], [type=radio])") && !state.drag) {
    const [stack, run] = state.view === "todo" ? [tdUndoStack, tdUndo] : state.view === "notes" ? [ntUndoStack, ntUndo] : state.view === "wiki" ? [wkUndoStack, wkUndo] : !SECTIONS.includes(state.view) ? [undoStack, undo] : [[]];
    if (stack.length) { e.preventDefault(); run(); return; }
  }
  if (e.target.closest?.("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "Escape" && state.q && !$("#filters").classList.contains("hidden")) { $("#q").value = ""; setFilter("q", ""); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
addEventListener("online", () => { syncedFiles.forEach((f) => f.flush()); refresh(); });
addEventListener("beforeunload", (e) => { commitText(); tdCommitEdit(); ntCommit(); wkCommit(); if ($("#nNew")?.classList.contains("open")) ntSaveNew(); if (syncedFiles.some((f) => f.pending.length)) e.preventDefault(); });
setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
// the phone's column tabs stick just under the header
new ResizeObserver(() => setVar("--hdr-h", $("header").offsetHeight + "px")).observe($("header"));

render();
refresh();
// ?go=todo|notes|whiteboard|tickets|devlog|wiki|apps|home opens that section (used by the phone widget's buttons)
{
  const go = new URLSearchParams(location.search).get("go");
  if (go) { history.replaceState(null, "", location.pathname); if (["home", "todo", "notes", "whiteboard", "tickets", "devlog", "wiki", "apps"].includes(go)) goSection(go); }
}
// (not inside the Android app: its files are on the phone already, and it updates them itself)
if ("serviceWorker" in navigator && !window.Capacitor?.isNativePlatform?.()) navigator.serviceWorker.register("sw.js").catch(() => {});
