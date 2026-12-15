// Undo for ticket changes: inverse ops through the normal queue, the toast, Ctrl/Cmd+Z.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ undo ============
// Each change remembers what the tickets it touched looked like before. Undo issues the inverse ops through
// the normal queue (so it syncs, and works offline): update ↔ update with the old values, archive ↔ restore,
// create ↔ delete, and a deleted ticket is created again (with a new id) with its old fields and epic.
// Only the fields the change touched are put back, so edits made since on another device stay.
const UNDO_FIELDS = ["type", "title", "description", "status", "epic", "priority"];
const undoStack = [];
const snapshot = () => new Map(tickets().map((t) => [t.id, { ...t }]));
const norm = (f, v) => f === "archived" ? !!v : f === "description" ? v || "" : v ?? null;
const differs = (a, b, f) => norm(f, a[f]) !== norm(f, b[f]);

function recordUndo(label, before) {
  const after = snapshot(), changes = [];
  for (const [id, b] of before) {
    const a = after.get(id);
    if (!a || [...UNDO_FIELDS, "archived"].some((f) => differs(a, b, f))) changes.push({ id, before: b, after: a ?? null });
  }
  for (const [id, a] of after) if (!before.has(id)) changes.push({ id, before: null, after: a });
  if (!changes.length) return;
  undoStack.push({ label, changes });
  if (undoStack.length > 50) undoStack.shift();
  showToast(label, true);
}

function undo() {
  const u = undoStack.pop();
  if (!u || !state.data) return;
  const list = [], newId = {};  // deleted id -> id of the re-created ticket
  const push = (o) => { o.at = now(); apply(state.data, o, {}); list.push({ op: o, message: list.length ? "" : `Undo: ${u.label}` }); };
  const live = (x) => x == null ? null : newId[x] ?? (byId(x) ? x : null);  // an epic, if it still exists
  // 1. remove what the change created
  const made = u.changes.filter((c) => !c.before && byId(c.id)).map((c) => c.id);
  if (made.length) push({ kind: "delete", ids: made });
  // 2. bring back what it deleted, epics first so their tickets can point at them again
  const gone = u.changes.filter((c) => !c.after && !byId(c.id))
    .sort((a, b) => (b.before.type === "epic") - (a.before.type === "epic"));
  for (const c of gone) {
    newId[c.id] = state.data.nextId;
    push({ kind: "create", ticket: { ...c.before, id: state.data.nextId, epic: c.before.type === "epic" ? null : live(c.before.epic) } });
  }
  const kept = u.changes.filter((c) => c.before && c.after && byId(c.id));
  // 3. archived flags. Archiving an epic also (un)archives its tickets, so epics go first, then each
  //    ticket is set back to where it should be (tickets the change didn't touch stay as they are now).
  const want = new Map(tickets().map((t) => [t.id, !!t.archived]));
  kept.forEach((c) => want.set(c.id, !!c.before.archived));
  const setArchived = (pick) => [true, false].forEach((v) => {
    const ids = tickets().filter((t) => pick(t) && want.get(t.id) === v && !!t.archived !== v).map((t) => t.id);
    if (ids.length) push({ kind: "archive", ids, value: v });
  });
  setArchived((t) => t.type === "epic");
  setArchived((t) => t.type !== "epic");
  // 4. fields, type changes first (turning an epic back into one comes before its tickets rejoin it)
  kept.sort((a, b) => differs(b.before, b.after, "type") - differs(a.before, a.after, "type"));
  for (const c of kept) {
    const patch = {};
    for (const f of UNDO_FIELDS) if (differs(c.before, c.after, f)) patch[f] = f === "epic" ? live(c.before.epic) : c.before[f];
    if (Object.keys(patch).length) push({ kind: "update", id: c.id, patch });
  }
  // an open ticket shows the restored values, not what was in its boxes
  if (state.openId != null && u.changes.some((c) => c.id === state.openId)) $("#modalRoot").innerHTML = "";
  if (list.length) { state.pending.push(...list); cache(); render(); flush(); }
  const back = gone.filter((c) => c.before.type !== "epic" || gone.length === 1).map((c) => `#${newId[c.id]}`);
  showToast(`Undone: ${u.label}${back.length && back.length <= 3 ? ` — back as ${back.join(", ")}` : ""}`, false);
}

// a save that had to replay on top of another device's gives new tickets new ids
function remapUndo(map) {
  const m = (x) => x != null && map[x] != null ? map[x] : x;
  for (const u of undoStack) for (const c of u.changes) {
    c.id = m(c.id);
    for (const t of [c.before, c.after]) if (t) { t.id = m(t.id); t.epic = m(t.epic); }
  }
}

let toastTimer = null;
function showToast(text, canUndo) {
  const el = $("#toast");
  el.innerHTML = `<span class="msg">${esc(text)}</span>
    ${canUndo ? `<button type="button" class="primary" data-undo title="Undo (Ctrl+Z)">Undo</button>` : ""}
    <button type="button" id="toastX" aria-label="Dismiss">✕</button>`;
  el.classList.remove("hidden");
  setVar("--toast-h", el.offsetHeight + 12 + "px");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, canUndo ? 6000 : 3000);
}
function hideToast() { clearTimeout(toastTimer); $("#toast").classList.add("hidden"); setVar("--toast-h", "0px"); }
$("#toast").addEventListener("click", (e) => {
  if (e.target.closest("[data-undo]")) undo();
  else if (e.target.closest("#toastX")) hideToast();
});
// keep the toast while the pointer or focus is on it
$("#toast").addEventListener("pointerenter", () => clearTimeout(toastTimer));
$("#toast").addEventListener("pointerleave", () => {
  clearTimeout(toastTimer);
  if (!$("#toast").classList.contains("hidden")) toastTimer = setTimeout(hideToast, 3000);
});
