// To Do section (todo.json: a simple checklist, with its own save queue).
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ To Do (simple checklist) ============
// todo.json next to tickets.json:
// { version: 1, categories: [{ id, name }], items: [{ id, text, done, cat: id|null, created, doneAt }] }
// Ids are short strings made on the device, so changes replay on top of another device's save without remapping.
const SECTIONS = ["todo", "devlog", "apps"]; // top-level sections besides Tickets (whose views are board/epics/archive)
const todoPath = () => cfg.path.replace(/[^/]*$/, "todo.json");
const tdNormal = (d) => ({ version: 1, ...(d || {}),
  categories: Array.isArray(d?.categories) ? d.categories : [], items: Array.isArray(d?.items) ? d.items : [] });
const td = { data: (() => { const c = JSON.parse(localStorage.getItem("todo.cache") || "null"); return c && tdNormal(c); })(),
  sha: localStorage.getItem("todo.sha"), pending: [], flushing: false, error: null,
  editing: null, renaming: null, folded: new Set(JSON.parse(localStorage.getItem("todo.folded") || "[]")) };
const tdCache = () => { localStorage.setItem("todo.cache", JSON.stringify(td.data)); if (td.sha) localStorage.setItem("todo.sha", td.sha); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function tdApply(d, o) {
  const item = (id) => d.items.find((x) => x.id === id);
  switch (o.kind) {
    case "add": if (!item(o.item.id)) d.items.push({ ...o.item, cat: d.categories.some((c) => c.id === o.item.cat) ? o.item.cat : null }); break;
    case "set": { const x = item(o.id); if (!x) break;
      if ("done" in o.patch && o.patch.done !== x.done) x.doneAt = o.patch.done ? o.at : null;
      Object.assign(x, o.patch); break; }
    case "del": d.items = d.items.filter((x) => !o.ids.includes(x.id)); break;
    case "addCat": if (!d.categories.some((c) => c.id === o.cat.id)) d.categories.push(o.cat); break;
    case "renameCat": { const c = d.categories.find((c) => c.id === o.id); if (c) c.name = o.name; break; }
    case "delCat": d.categories = d.categories.filter((c) => c.id !== o.id); d.items = d.items.filter((x) => x.cat !== o.id); break;
  }
}
function tdOp(o, message) {
  o.at = now();
  tdApply(td.data, o);
  td.pending.push({ op: o, message: "To Do: " + message });
  tdCache(); render(); tdFlush();
}
async function tdFlush() {
  if (td.flushing || !td.pending.length) return;
  td.flushing = true; setSync();
  try {
    while (td.pending.length) {
      const batch = td.pending.length;
      try {
        td.sha = await pushRemote(serialize(td.data), td.sha, td.pending.map((p) => p.message).join("; "), todoPath());
        td.pending.splice(0, batch); td.error = null;
      } catch (e) {
        if (!e.conflict) throw e;
        // another device saved first: take theirs and replay ours on top
        const r = await fetchRemote(todoPath());
        const d = tdNormal(r.data);
        td.pending.forEach((p) => tdApply(d, p.op));
        td.data = d; td.sha = r.sha; render();
      }
      tdCache();
    }
  } catch (e) {
    td.error = navigator.onLine ? e.message : "Offline — will retry";
    setTimeout(tdFlush, 5000);
  } finally { td.flushing = false; setSync(); }
}
async function tdRefresh() {
  if (!configured() || td.flushing || td.pending.length) return;
  try {
    const r = await fetchRemote(todoPath());
    td.error = null;
    if (r.sha !== td.sha || !td.data) { td.data = tdNormal(r.data); td.sha = r.sha; tdCache(); if (state.view === "todo") render(); }
  } catch (e) { td.error = navigator.onLine ? e.message : "Offline"; if (state.view === "todo" && !td.data) render(); }
  setSync();
}

const tdCatOptions = (sel) => `<option value="">No category</option>` +
  td.data.categories.map((c) => `<option value="${esc(c.id)}" ${sel === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("");

function renderTodo(main) {
  if (!td.data) { main.innerHTML = `<div class="empty">${td.error ? esc(td.error) : "Loading the to-do list…"}</div>`; tdRefresh(); return; }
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
            <button type="button" class="danger" data-tddel="${esc(x.id)}">Delete</button>
            <button type="button" class="primary" data-tdsave>Done</button></div></div></li>`
    : `<li class="td-row ${x.done ? "done" : ""}" data-titem="${esc(x.id)}">
        <input type="checkbox" class="td-check" data-tdcheck="${esc(x.id)}" ${x.done ? "checked" : ""} aria-label="Done: ${esc(x.text)}">
        <span class="td-text" data-tdedit="${esc(x.id)}" title="Edit">${esc(x.text)}</span></li>`;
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
      <input type="text" id="tdText" placeholder="Add something to do…" title="Shortcut: N" autocomplete="off" enterkeyhint="done">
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

function tdAdd(text, cat) {
  text = text.trim(); if (!text) return;
  tdOp({ kind: "add", item: { id: uid(), text, done: false, cat: cat || null, created: now(), doneAt: null } }, `add ${text}`);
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
