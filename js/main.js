// Wiring: navigation, global keys, polling, start-up. Loaded last.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ wiring ============
function setView(view) {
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
$("#section").onclick = (e) => {
  const b = e.target.closest("[data-section]"); if (!b) return;
  const s = b.dataset.section;
  if (s === "apps") { apps.open = null; appsRefresh(); }
  if (s === "todo") td.refresh();
  setView(s === "tickets" ? state.ticketView : s);
};
$("#dlNav").onclick = (e) => {
  const b = e.target.closest("[data-dlpage]"); if (!b) return;
  dl.page = b.dataset.dlpage; localStorage.setItem("devlog.page", dl.page); render();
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
  if (o && !e.target.closest("[data-restore],[data-delete]")) { if (state.openId != null) commitText(); openTicket(+o.dataset.open); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.drag) { endDrag(false); return; }
  // cards are focusable: Enter or Space opens one
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("#main .card")) { e.preventDefault(); e.target.click(); return; }
  if (e.key === "Escape" && $("#modalRoot").innerHTML) { state.openId != null ? closeModal() : ($("#modalRoot").innerHTML = ""); return; }
  if (e.key === "Escape" && state.selecting) { e.preventDefault(); stopSelect(); return; }
  // Ctrl/Cmd+Z undoes the last change in this section: tickets or To Do (text boxes keep their own undo)
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z"
      && !e.target.matches?.("textarea, input:not([type=checkbox], [type=radio])") && !state.drag) {
    const [stack, run] = state.view === "todo" ? [tdUndoStack, tdUndo] : !SECTIONS.includes(state.view) ? [undoStack, undo] : [[]];
    if (stack.length) { e.preventDefault(); run(); return; }
  }
  if (e.target.closest?.("input, textarea, select") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "n" && state.view === "board" && configured()) { e.preventDefault(); $("#addTitle")?.focus(); }
  if (e.key === "/" && !$("#filters").classList.contains("hidden")) { e.preventDefault(); $("#q").focus(); $("#q").select(); }
  if (e.key === "Escape" && state.q && !$("#filters").classList.contains("hidden")) { $("#q").value = ""; setFilter("q", ""); }
  if (e.key === "n" && state.view === "todo" && configured()) { e.preventDefault(); $("#tdText")?.focus(); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
addEventListener("online", () => { syncedFiles.forEach((f) => f.flush()); refresh(); });
addEventListener("beforeunload", (e) => { commitText(); tdCommitEdit(); if (syncedFiles.some((f) => f.pending.length)) e.preventDefault(); });
setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
// the phone's column tabs stick just under the header
new ResizeObserver(() => setVar("--hdr-h", $("header").offsetHeight + "px")).observe($("header"));

render();
refresh();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
