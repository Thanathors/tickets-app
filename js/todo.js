// To Do section (todo.json: a simple checklist, synced through the shared store).
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ To Do (simple checklist) ============
// todo.json next to tickets.json:
// { version: 1, categories: [{ id, name }], items: [{ id, text, done, cat: id|null, created, doneAt }] }
// Ids are short strings made on the device, so changes replay on top of another device's save without remapping.
const SECTIONS = ["home", "todo", "notes", "devlog", "wiki", "apps"]; // top-level sections besides Tickets (whose views are board/epics/archive)
const todoPath = () => cfg.path.replace(/[^/]*$/, "todo.json");
const tdNormal = (d) => ({ version: 1, ...(d || {}),
  categories: Array.isArray(d?.categories) ? d.categories : [], items: Array.isArray(d?.items) ? d.items : [] });
// todo.json on the shared store (td.data, td.change, td.refresh…), plus what this device is showing
const td = Object.assign(syncedFile({
  name: "todo", path: todoPath, apply: tdApply, normal: tdNormal,
  onChange: () => { if (state.view === "todo" || state.view === "home") render(); },
  onError: () => { if (state.view === "todo" && !td.data) render(); },
}), { editing: null, renaming: null, folded: new Set(JSON.parse(localStorage.getItem("todo.folded") || "[]")) });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ops: add {item, before?}, set {id, patch}, del {ids}, addCat {cat, before?}, renameCat {id, name}, delCat {id, keepItems?}
// `before`: put it back in front of that id (undo restores the old order); `keepItems`: its items move to No category
function tdApply(d, o) {
  const item = (id) => d.items.find((x) => x.id === id), hasCat = (id) => d.categories.some((c) => c.id === id);
  const insert = (list, x) => { const i = list.findIndex((y) => y.id === o.before); i < 0 ? list.push(x) : list.splice(i, 0, x); };
  switch (o.kind) {
    case "add": if (!item(o.item.id)) insert(d.items, { ...o.item, cat: hasCat(o.item.cat) ? o.item.cat : null }); break;
    case "set": { const x = item(o.id); if (!x) break;
      if ("done" in o.patch && o.patch.done !== x.done) x.doneAt = o.patch.done ? o.at : null;
      Object.assign(x, o.patch);
      if (x.cat != null && !hasCat(x.cat)) x.cat = null;  // its category was deleted (on another device)
      break; }
    case "del": d.items = d.items.filter((x) => !o.ids.includes(x.id)); break;
    case "addCat": if (!hasCat(o.cat.id)) insert(d.categories, o.cat); break;
    case "renameCat": { const c = d.categories.find((c) => c.id === o.id); if (c) c.name = o.name; break; }
    case "delCat": d.categories = d.categories.filter((c) => c.id !== o.id);
      if (o.keepItems) d.items.forEach((x) => { if (x.cat === o.id) x.cat = null; });
      else d.items = d.items.filter((x) => x.cat !== o.id);
      break;
  }
}
// every To Do change goes through here, so it can be undone
function tdOp(o, message) {
  const before = tdSnap();
  td.change(o, "To Do: " + message);
  tdRecordUndo(message, before);
}

// ---- undo (same idea as the tickets' undo: inverse ops through the queue, so it syncs and works offline) ----
// Ids are kept, so an undone delete brings back the very same item or category, in its old place.
// Only what the change touched is put back: edits made since on another device stay.
const TD_FIELDS = ["text", "done", "cat", "due"];
const tdUndoStack = [];
const tdSnap = () => ({ cats: td.data.categories.map((c) => ({ ...c })), items: td.data.items.map((x) => ({ ...x })) });
const tdDiff = (b, a) => TD_FIELDS.some((f) => (b[f] ?? null) !== (a[f] ?? null));

function tdRecordUndo(label, before) {
  const after = tdSnap(), changes = [];
  const pair = (bs, as, kind, changed) => {
    const am = new Map(as.map((x) => [x.id, x])), bm = new Map(bs.map((x) => [x.id, x]));
    bs.forEach((b, i) => { const a = am.get(b.id);
      if (!a || changed(b, a)) changes.push({ kind, id: b.id, before: b, after: a ?? null, next: bs.slice(i + 1).map((x) => x.id) }); });
    as.forEach((a) => { if (!bm.has(a.id)) changes.push({ kind, id: a.id, before: null, after: a }); });
  };
  pair(before.cats, after.cats, "cat", (b, a) => b.name !== a.name);
  pair(before.items, after.items, "item", tdDiff);
  if (!changes.length) return;
  tdUndoStack.push({ label, changes });
  if (tdUndoStack.length > 50) tdUndoStack.shift();
  showToast(label, tdUndo);
}

function tdUndo() {
  const u = tdUndoStack.pop();
  if (!u || !td.data) return;
  let n = 0;
  const push = (o) => td.add(o, n++ ? "" : `To Do: Undo: ${u.label}`);
  const cat = (id) => td.data.categories.find((c) => c.id === id), item = (id) => td.data.items.find((x) => x.id === id);
  const of = (kind) => u.changes.filter((c) => c.kind === kind);
  // in front of the first of its old neighbours that is there now (restored last-to-first, so restored ones count)
  const before = (c, list) => c.next.find((id) => list.some((x) => x.id === id));
  // 1. categories it deleted come back first, so their items can return to them
  for (const c of of("cat").filter((c) => !c.after && !cat(c.id)).reverse())
    push({ kind: "addCat", cat: { ...c.before }, before: before(c, td.data.categories) });
  // 2. items it deleted come back where they were; items it added go
  for (const c of of("item").filter((c) => !c.after && !item(c.id)).reverse())
    push({ kind: "add", item: { ...c.before }, before: before(c, td.data.items) });
  const made = of("item").filter((c) => !c.before && item(c.id)).map((c) => c.id);
  if (made.length) push({ kind: "del", ids: made });
  // 3. items it changed get their old text, tick (and when it was ticked) and category
  for (const c of of("item").filter((c) => c.before && c.after && item(c.id))) {
    const cur = item(c.id), patch = {};
    for (const f of TD_FIELDS) if ((c.before[f] ?? null) !== (c.after[f] ?? null)) patch[f] = c.before[f] ?? null;
    if ("done" in patch) patch.doneAt = c.before.doneAt ?? null;
    if ("cat" in patch && patch.cat != null && !cat(patch.cat)) patch.cat = null;
    if (Object.keys(patch).some((f) => (cur[f] ?? null) !== patch[f])) push({ kind: "set", id: c.id, patch });
  }
  // 4. category names back; categories it added go (anything put in them since moves to No category)
  for (const c of of("cat").filter((c) => c.before && c.after && cat(c.id)))
    if (cat(c.id).name !== c.before.name) push({ kind: "renameCat", id: c.id, name: c.before.name });
  for (const c of of("cat").filter((c) => !c.before && cat(c.id))) push({ kind: "delCat", id: c.id, keepItems: true });
  if (td.editing && !item(td.editing)) td.editing = null;
  if (td.renaming && !cat(td.renaming)) td.renaming = null;
  if (n) td.save();
  showToast(`Undone: ${u.label}`);
}

const tdCatOptions = (sel) => `<option value="">No category</option>` +
  td.data.categories.map((c) => `<option value="${esc(c.id)}" ${sel === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("");

function renderTodo(main) {
  if (!td.data) { main.innerHTML = `<div class="empty">${td.error ? esc(td.error) : "Loading the to-do list…"}</div>`; td.refresh(); return; }
  // keep what's being typed (and where) when a sync re-renders
  const texts = () => [...main.querySelectorAll("input[type=text]")];
  const active = document.activeElement, focusKey = texts().includes(active) ? tdKey(active) : null;
  const keep = Object.fromEntries(texts().map((i) => [tdKey(i), i.value]));
  const { categories, items } = td.data;
  if (td.editing && !items.some((x) => x.id === td.editing)) td.editing = null;
  const open = items.filter((x) => !x.done).length, done = items.length - open;
  const groups = [...categories.map((c) => ({ ...c })), { id: null, name: "No category" }]
    .map((g) => ({ ...g, items: items.filter((x) => (x.cat ?? null) === g.id) }))
    .filter((g) => g.id != null || g.items.length);
  const addCat = localStorage.getItem("todo.addCat") || "";
  const row = (x) => td.editing === x.id
    ? `<li class="td-row editing ${x.done ? "done" : ""}" data-titem="${esc(x.id)}">
        <input type="checkbox" class="td-check" data-tdcheck="${esc(x.id)}" ${x.done ? "checked" : ""} aria-label="Done">
        <div class="td-edit"><input type="text" id="tdEditText" value="${esc(x.text)}" autocomplete="off" enterkeyhint="done">
          <div class="td-editbar"><select id="tdEditCat" title="Category">${tdCatOptions(x.cat ?? null)}</select>
            ${dueBtn("todo:" + x.id, x.due)}
            <button type="button" class="danger" data-tddel="${esc(x.id)}">Delete</button>
            <button type="button" class="primary" data-tdsave>Done</button></div></div></li>`
    : `<li class="td-row ${x.done ? "done" : ""}" data-titem="${esc(x.id)}">
        <input type="checkbox" class="td-check" data-tdcheck="${esc(x.id)}" ${x.done ? "checked" : ""} aria-label="Done: ${esc(x.text)}">
        <span class="td-text" data-tdedit="${esc(x.id)}" title="Edit">${esc(x.text)}</span>${x.due ? `<button type="button" class="duechip-btn" data-duepick="todo:${esc(x.id)}">${dueChip(x.due)}</button>` : ""}</li>`;
  const group = (g) => {
    const key = g.id ?? "", left = g.items.filter((x) => !x.done);
    const sorted = [...left, ...g.items.filter((x) => x.done)];
    const folded = td.folded.has(key);
    return `<section class="td-cat ${g.id == null ? "nocat" : ""} ${folded ? "folded" : ""}" data-tcat="${esc(key)}">
      <div class="td-head"><button class="td-fold" data-tdfold="${esc(key)}" aria-label="${folded ? "Show" : "Hide"} items" aria-expanded="${!folded}">▾</button>
        ${td.renaming === g.id && g.id != null
          ? `<form class="td-rename" data-tdrenameform><input type="text" id="tdRename" value="${esc(g.name)}" autocomplete="off" enterkeyhint="done">
              <button type="submit" class="primary">Save</button><button type="button" data-tdrenamecancel>Cancel</button>
              <button type="button" class="danger" data-tddelcat="${esc(g.id)}">Delete</button></form>`
          : `<span class="td-name" ${g.id != null ? `data-tdrename="${esc(g.id)}" title="Rename or delete"` : ""}>${esc(g.name)}</span>
             <span class="n ${g.items.length && !left.length ? "zero" : ""}" title="${left.length} left of ${g.items.length}">${left.length}</span>`}</div>
      <ul class="td-items">${sorted.map(row).join("")}</ul>
      <form class="td-quick" data-tdquickform="${esc(key)}"><input type="text" data-tdquick="${esc(key)}" placeholder="+ Add to ${esc(g.name)}" autocomplete="off" enterkeyhint="done"></form>
    </section>`;
  };
  main.innerHTML = `
    <div class="dl-head"><div><div class="dl-eyebrow">Checklist</div><h2>To Do</h2></div>
      <div class="dl-stats"><span><b>${open}</b>left</span><span><b>${done}</b>done</span></div></div>
    <form class="add" id="tdAdd">
      <select id="tdCat" title="Category for the new item">${tdCatOptions(categories.some((c) => c.id === addCat) ? addCat : null)}</select>
      <input type="text" id="tdText" placeholder="Add something to do…" autocomplete="off" enterkeyhint="done">
      <button class="primary" id="addBtn">Add</button>
    </form>
    ${groups.length ? `<div class="td-grid">${groups.map(group).join("")}</div>`
      : `<div class="list"><div class="empty">Nothing to do yet. Add a category below, or just add an item above.</div></div>`}
    <div class="td-foot">
      <form id="tdCatAdd"><input type="text" id="tdCatName" placeholder="New category…" autocomplete="off" enterkeyhint="done"></form>
      ${done ? `<button data-tdclear title="Remove every checked item">Clear ${done} done</button>` : ""}
    </div>`;
  for (const i of texts()) {
    const k = tdKey(i);
    if (k in keep) i.value = keep[k];
    if (k === focusKey) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
}
// which field an input is, stable across re-renders (the edit box belongs to its item, the rename box to its category)
const tdKey = (i) => i.id === "tdEditText" ? "edit:" + i.closest("[data-titem]")?.dataset.titem
  : i.id === "tdRename" ? "ren:" + i.closest("[data-tcat]")?.dataset.tcat
  : i.id || "quick:" + i.dataset.tdquick;

function tdAdd(text, cat, due = null) {
  text = text.trim(); if (!text) return;
  tdOp({ kind: "add", item: { id: uid(), text, done: false, cat: cat || null, due: due || null, created: now(), doneAt: null } }, `add ${text}`);
}
function tdCommitEdit() {
  const id = td.editing, x = td.data?.items.find((i) => i.id === id), inp = $("#tdEditText");
  if (!x || !inp) return;
  const text = inp.value.trim();
  if (text && text !== x.text) tdOp({ kind: "set", id, patch: { text } }, `edit ${text}`);
}
function tdCloseEdit() { tdCommitEdit(); td.editing = null; render(); }

document.addEventListener("change", (e) => {
  if (e.target.id === "tdCat") { localStorage.setItem("todo.addCat", e.target.value); return; }
  if (e.target.id === "tdEditCat") {
    const x = td.data.items.find((i) => i.id === td.editing); if (!x) return;
    tdCommitEdit(); tdOp({ kind: "set", id: x.id, patch: { cat: e.target.value || null } }, `move ${x.text}`);
  }
});
document.addEventListener("click", (e) => {
  if (state.view !== "todo") return;
  const t = e.target;
  // ticked here rather than on "change": closing an edit re-renders, which would drop that event
  const c = t.closest("[data-tdcheck]");
  if (c) {
    if (td.editing && !c.closest(".td-row.editing")) { tdCommitEdit(); td.editing = null; }
    const x = td.data.items.find((i) => i.id === c.dataset.tdcheck);
    if (x) tdOp({ kind: "set", id: x.id, patch: { done: c.checked } }, `${c.checked ? "done" : "undone"} ${x.text}`);
    return;
  }
  // clicking outside the row being edited saves and closes it
  if (td.editing && !t.closest(".td-row.editing")) { tdCommitEdit(); td.editing = null; if (!t.closest("[data-tdedit]")) render(); }
  const ed = t.closest("[data-tdedit]");
  if (ed) { td.editing = ed.dataset.tdedit; td.renaming = null; render(); const i = $("#tdEditText"); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); return; }
  if (t.closest("[data-tdsave]")) { tdCloseEdit(); return; }
  const del = t.closest("[data-tddel]");
  if (del) { td.editing = null; const x = td.data.items.find((i) => i.id === del.dataset.tddel);
    if (x) tdOp({ kind: "del", ids: [x.id] }, `delete ${x.text}`); return; }
  const fold = t.closest("[data-tdfold]");
  if (fold) { const k = fold.dataset.tdfold; td.folded.has(k) ? td.folded.delete(k) : td.folded.add(k);
    localStorage.setItem("todo.folded", JSON.stringify([...td.folded])); render(); return; }
  const rn = t.closest("[data-tdrename]");
  if (rn) { td.renaming = rn.dataset.tdrename; render(); const i = $("#tdRename"); i?.focus(); i?.select(); return; }
  if (t.closest("[data-tdrenamecancel]")) { td.renaming = null; render(); return; }
  const dc = t.closest("[data-tddelcat]");
  if (dc) { const c = td.data.categories.find((c) => c.id === dc.dataset.tddelcat); if (!c) return;
    const n = td.data.items.filter((x) => x.cat === c.id).length;
    if (!confirm(n ? `Delete "${c.name}" and its ${n} item${n === 1 ? "" : "s"}?` : `Delete "${c.name}"?`)) return;
    td.renaming = null; tdOp({ kind: "delCat", id: c.id }, `delete category ${c.name}`); return; }
  if (t.closest("[data-tdclear]")) { const ids = td.data.items.filter((x) => x.done).map((x) => x.id);
    if (ids.length && confirm(`Remove the ${ids.length} checked item${ids.length === 1 ? "" : "s"}?`)) tdOp({ kind: "del", ids }, `clear ${ids.length} done`); }
});
document.addEventListener("keydown", (e) => {
  if (e.target.id === "tdEditText" && (e.key === "Enter" || e.key === "Escape")) { e.preventDefault(); e.stopPropagation(); tdCloseEdit(); }
  if (e.target.id === "tdRename" && e.key === "Escape") { e.stopPropagation(); td.renaming = null; render(); }
}, true);
document.addEventListener("submit", (e) => {
  const f = e.target;
  if (f.id === "tdAdd") { e.preventDefault(); const i = $("#tdText"); if (!i.value.trim()) { i.focus(); return; }
    tdAdd(i.value, $("#tdCat").value); $("#tdText").value = ""; $("#tdText").focus(); return; }
  if (f.dataset.tdquickform != null) { e.preventDefault(); const k = f.dataset.tdquickform, i = $("input", f); if (!i.value.trim()) return;
    tdAdd(i.value, k); const n = $(`[data-tdquick="${CSS.escape(k)}"]`); if (n) { n.value = ""; n.focus(); } return; }
  if (f.id === "tdCatAdd") { e.preventDefault(); const name = $("#tdCatName").value.trim(); if (!name) return;
    tdOp({ kind: "addCat", cat: { id: uid(), name } }, `add category ${name}`); $("#tdCatName").value = ""; $("#tdCatName").focus(); return; }
  if (f.dataset.tdrenameform != null) { e.preventDefault(); const name = $("#tdRename").value.trim(), id = td.renaming;
    td.renaming = null; const c = td.data.categories.find((c) => c.id === id);
    if (c && name && name !== c.name) tdOp({ kind: "renameCat", id, name }, `rename ${c.name} → ${name}`); else render(); }
});
