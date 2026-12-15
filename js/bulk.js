// Select mode and bulk actions.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ select mode + bulk actions ============
// "Select" (or Ctrl/Cmd+click, or a finger's long-press) picks tickets; a bar then changes them all at once.
// A bulk change is one batch of ops, so it saves as one commit and undoes as one step.
const SEL_VIEWS = ["board", "archive", "epics"];
const checkHtml = `<span class="check" aria-hidden="true"></span>`;
const selCls = (id) => state.selecting && state.sel.has(id) ? " sel" : "";
const selAttrs = (id) => `data-sel="${id}" ` + (state.selecting ? `role="checkbox" aria-checked="${state.sel.has(id)}"` : `role="button"`);
// what each view can select: board tasks/bugs, archived tickets, live epics
const selFits = (t) => state.view === "board" ? !t.archived && t.type !== "epic"
  : state.view === "archive" ? !!t.archived : t.type === "epic" && !t.archived;
const selTickets = () => [...state.sel].map(byId).filter(Boolean);

function startSelect(id) {
  state.selecting = true;
  if (id != null) state.sel.add(id);
  render();
}
function stopSelect() { state.selecting = false; state.sel.clear(); render(); }
function toggleSel(id, on = !state.sel.has(id)) {
  on ? state.sel.add(id) : state.sel.delete(id);
  document.querySelectorAll(`#main [data-sel="${id}"]`).forEach((el) => { el.classList.toggle("sel", on); el.setAttribute("aria-checked", on); });
  renderBulkBar();
}
// what's on screen right now (on a phone: the visible column only)
const shownSel = () => [...document.querySelectorAll("#main [data-sel]")].filter((el) => el.offsetParent).map((el) => +el.dataset.sel);

let bulkEpicKey = null;
function renderBulkBar() {
  const can = configured() && !!state.data && SEL_VIEWS.includes(state.view);
  if (state.selecting && !can) { state.selecting = false; state.sel.clear(); }
  const on = state.selecting;
  document.body.classList.toggle("selecting", on);
  const btn = $("#selectBtn");
  btn.classList.toggle("hidden", !can);
  btn.setAttribute("aria-pressed", on);
  $("#bulkBar").classList.toggle("hidden", !on);
  if (!on) return;
  // drop what was deleted, archived or restored elsewhere (a sync, an undo); keep what a filter only hides
  for (const id of state.sel) { const t = byId(id); if (!t || !selFits(t)) state.sel.delete(id); }
  const inDom = new Set([...document.querySelectorAll("#main [data-sel]")].map((el) => +el.dataset.sel));
  const n = state.sel.size, hidden = [...state.sel].filter((id) => !inDom.has(id)).length;
  $("#bulkN").innerHTML = `${n} selected${hidden ? ` <small>${hidden} hidden by filters</small>` : ""}`;
  const v = state.view;
  const show = { bStatus: v === "board", bEpic: v === "board", bPrio: v === "board", bArchive: v !== "archive", bRestore: v === "archive", bDelete: v === "archive" };
  for (const [k, vis] of Object.entries(show)) { const el = $("#" + k); el.classList.toggle("hidden", !vis); el.disabled = !n; }
  if (!$("#bStatus").options.length) {
    $("#bStatus").innerHTML = `<option value="">Status</option>` + STATUSES.map(([s, l]) => `<option value="${s}">${l}</option>`).join("");
    $("#bPrio").innerHTML = `<option value="">Priority</option><option value="none">No priority</option>` +
      PRIORITIES.map((p) => `<option value="${p}">P${p}</option>`).join("");
  }
  // rebuilt only when the epics change, so an open picker isn't pulled away by a sync
  const key = JSON.stringify(epics().map((e) => [e.id, e.title]));
  if (key !== bulkEpicKey) {
    bulkEpicKey = key;
    $("#bEpic").innerHTML = `<option value="">Epic</option><option value="none">No epic</option>` +
      epics().map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join("");
  }
  const shown = shownSel();
  $("#bAll").disabled = !shown.length || shown.every((id) => state.sel.has(id));
  $("#bClear").disabled = !n;
}
// the page keeps room under the board for the bar (and the undo toast sits above it)
new ResizeObserver(() => {
  const bar = $("#bulkBar");
  setVar("--bar-h", bar.offsetHeight ? Math.max(0, innerHeight - bar.getBoundingClientRect().top) + "px" : "0px");
}).observe($("#bulkBar"));

// one batch, one commit message, one undo step
function bulk(ops, label) {
  if (!ops.length) { showToast("Nothing to change", false); return; }
  runOps(ops.map((o, i) => ({ op: o, message: i ? "" : label })), label);
}
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function bulkSet(field, value, what) {
  const ts = selTickets().filter((t) => t.type !== "epic" && (t[field] ?? null) !== value);
  bulk(ts.map((t) => ({ kind: "update", id: t.id, patch: { [field]: value } })), `${plural(ts.length, "ticket")} → ${what}`);
}
$("#bStatus").onchange = (e) => { const s = e.target.value; e.target.value = ""; if (s) bulkSet("status", s, STATUS_LABEL[s]); };
$("#bEpic").onchange = (e) => {
  const v = e.target.value; e.target.value = ""; if (!v) return;
  const epic = v === "none" ? null : +v;
  bulkSet("epic", epic, epic == null ? "no epic" : byId(epic)?.title ?? "epic");
};
$("#bPrio").onchange = (e) => {
  const v = e.target.value; e.target.value = ""; if (!v) return;
  bulkSet("priority", v === "none" ? null : +v, v === "none" ? "no priority" : `P${v}`);
};
$("#bArchive").onclick = () => {
  const ids = selTickets().filter((t) => !t.archived).map((t) => t.id);
  bulk(ids.length ? [{ kind: "archive", ids, value: true }] : [], `Archive ${plural(ids.length, state.view === "epics" ? "epic" : "ticket")}`);
};
$("#bRestore").onclick = () => {
  const ids = selTickets().filter((t) => t.archived).map((t) => t.id);
  bulk(ids.length ? [{ kind: "archive", ids, value: false }] : [], `Restore ${plural(ids.length, "ticket")}`);
};
$("#bDelete").onclick = () => {
  const ids = selTickets().filter((t) => t.archived).map((t) => t.id);
  if (ids.length && !confirm(`Delete ${plural(ids.length, "ticket")} for good?`)) return;
  bulk(ids.length ? [{ kind: "delete", ids }] : [], `Delete ${plural(ids.length, "ticket")}`);
};
$("#bAll").onclick = () => { shownSel().forEach((id) => state.sel.add(id)); render(); };
$("#bClear").onclick = () => { state.sel.clear(); render(); };
$("#bDone").onclick = stopSelect;
$("#selectBtn").onclick = () => state.selecting ? stopSelect() : startSelect();
// in select mode a tap (or Enter/Space) toggles instead of opening; Ctrl/Cmd+click starts select mode
document.addEventListener("click", (e) => {
  const el = e.target.closest?.("#main [data-sel]");
  if (!el || !(state.selecting || e.ctrlKey || e.metaKey)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const id = +el.dataset.sel;
  if (!state.selecting) startSelect(id); else toggleSel(id);
}, true);
