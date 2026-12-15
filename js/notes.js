// Notes section (notes.json: free-form notes on colored cards, synced through the shared store).
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ notes ============
// notes.json next to tickets.json, newest first:
// { version: 1, notes: [{ id, title, text, color: ""|red|orange|…, pinned, archived, created, updated }] }
// Ids are short strings made on the device (like To Do's), so changes replay on top of another device's save.
const NOTE_COLORS = [["", "Default"], ["red", "Red"], ["orange", "Orange"], ["yellow", "Yellow"], ["green", "Green"],
  ["teal", "Teal"], ["blue", "Blue"], ["purple", "Purple"], ["pink", "Pink"], ["gray", "Gray"]];
const N_FIELDS = ["title", "text", "color", "pinned", "archived"];
const notesPath = () => cfg.path.replace(/[^/]*$/, "notes.json");
const ntNormal = (d) => ({ version: 1, ...(d || {}), notes: Array.isArray(d?.notes) ? d.notes : [] });
// notes.json on the shared store (nt.data, nt.change, nt.refresh…), plus what this device is showing
const nt = Object.assign(syncedFile({
  name: "notes", path: notesPath, apply: ntApply, normal: ntNormal,
  onChange: () => { if (state.view === "notes" || state.view === "home") render(); },
  onError: () => { if (state.view === "notes" && !nt.data) render(); },
}), { open: null, archive: localStorage.getItem("notes.page") === "archive", q: "", cols: 0 });
const ntNote = (id) => nt.data?.notes.find((n) => n.id === id);
const PIN_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6l-1 7 4 3v2H6v-2l4-3z"/><path d="M12 15v6"/></svg>`;

// ops: add {note, before?}, set {id, patch}, del {ids}
// `before`: in front of that id, or at the end if it is null or gone (undo puts a note back in its old place); none: at the top
function ntApply(d, o) {
  const note = (id) => d.notes.find((n) => n.id === id);
  switch (o.kind) {
    case "add": if (!note(o.note.id)) {
      const i = o.before === undefined ? 0 : d.notes.findIndex((n) => n.id === o.before);
      i < 0 ? d.notes.push({ ...o.note }) : d.notes.splice(i, 0, { ...o.note });
    } break;
    case "set": { const n = note(o.id); if (n) Object.assign(n, o.patch, { updated: o.at }); break; }
    case "del": d.notes = d.notes.filter((n) => !o.ids.includes(n.id)); break;
  }
}

// ---- undo (same idea as To Do's: inverse ops through the queue; ids are kept, so a deleted note comes back as itself) ----
const ntUndoStack = [];
const ntSnap = () => nt.data.notes.map((n) => ({ ...n }));
function ntOp(o, message) {
  const before = ntSnap();
  nt.change(o, "Notes: " + message);
  const after = ntSnap(), am = new Map(after.map((n) => [n.id, n])), bm = new Map(before.map((n) => [n.id, n])), changes = [];
  before.forEach((b, i) => { const a = am.get(b.id);
    if (!a || N_FIELDS.some((f) => (b[f] ?? null) !== (a[f] ?? null)))
      changes.push({ id: b.id, before: b, after: a ?? null, next: before.slice(i + 1).map((n) => n.id) }); });
  after.forEach((a) => { if (!bm.has(a.id)) changes.push({ id: a.id, before: null, after: a }); });
  if (!changes.length) return;
  ntUndoStack.push({ label: message, changes });
  if (ntUndoStack.length > 50) ntUndoStack.shift();
  showToast(message[0].toUpperCase() + message.slice(1), ntUndo);
}
function ntUndo() {
  const u = ntUndoStack.pop();
  if (!u || !nt.data) return;
  let k = 0;
  const push = (o) => nt.add(o, k++ ? "" : `Notes: Undo: ${u.label}`);
  // deleted notes come back where they were (last to first, so the ones put back count as neighbours)
  for (const c of u.changes.filter((c) => !c.after && !ntNote(c.id)).reverse())
    push({ kind: "add", note: { ...c.before }, before: c.next.find((id) => ntNote(id)) ?? null });
  const made = u.changes.filter((c) => !c.before && ntNote(c.id)).map((c) => c.id);
  if (made.length) push({ kind: "del", ids: made });
  for (const c of u.changes.filter((c) => c.before && c.after && ntNote(c.id))) {
    const patch = {};
    for (const f of N_FIELDS) if ((c.before[f] ?? null) !== (c.after[f] ?? null)) patch[f] = c.before[f] ?? null;
    if (Object.keys(patch).length) push({ kind: "set", id: c.id, patch });
  }
  // the open note shows what was put back, not what was in its boxes
  if (nt.open && u.changes.some((c) => c.id === nt.open)) ntClose(false);
  if (k) nt.save();
  showToast(`Undone: ${u.label}`);
}
const ntName = (title, text) => title || text.trim().split("\n")[0].slice(0, 40) || "note";

// ---- rendering ----
const ntDots = (sel) => `<div class="n-colors" role="group" aria-label="Color">${NOTE_COLORS.map(([c, l]) =>
  `<button type="button" class="n-dot" data-ncolor="${c}" data-c="${c}" title="${l}" aria-label="${l}" aria-pressed="${c === (sel || "")}"></button>`).join("")}</div>`;
const ntPinBtn = (attr, on) => `<button type="button" class="n-pin" ${attr} aria-pressed="${on}" title="${on ? "Unpin" : "Pin"}" aria-label="${on ? "Unpin" : "Pin"}">${PIN_SVG}</button>`;
const ntCard = (n) => `<article class="note${n.pinned ? " pinned" : ""}" data-note="${esc(n.id)}" data-c="${esc(n.color || "")}" tabindex="0">
    ${n.archived ? "" : ntPinBtn(`data-npin="${esc(n.id)}"`, !!n.pinned)}
    ${n.title ? `<h3>${esc(n.title)}</h3>` : ""}${n.text ? `<div class="n-text">${esc(n.text)}</div>` : ""}</article>`;
const ntMatch = (n) => { const q = nt.q.trim().toLowerCase(); return !q || `${n.title}\n${n.text}`.toLowerCase().includes(q); };

// notes go across, then down: each one into the shortest column so far (heights guessed from the text)
const ntColCount = () => {
  const w = $("#nList")?.clientWidth || innerWidth - 32, min = innerWidth <= 720 ? 150 : 230;
  return Math.max(1, Math.floor((w + 12) / (min + 12)));
};
function ntGrid(list) {
  const n = ntColCount(), cols = Array.from({ length: n }, () => ({ h: 0, items: [] }));
  const perLine = Math.max(12, (($("#nList")?.clientWidth || innerWidth) / n - 28) / 7.6);
  for (const note of list) {
    const lines = note.text ? note.text.split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / perLine)), 0) : 0;
    const c = cols.reduce((a, b) => (b.h < a.h ? b : a));
    c.items.push(note); c.h += 40 + (note.title ? 26 : 0) + Math.min(lines, 12) * 21;
  }
  return `<div class="n-grid">${cols.map((c) => `<div class="n-col">${c.items.map(ntCard).join("")}</div>`).join("")}</div>`;
}

function renderNotes(main) {
  if (!nt.data) { main.innerHTML = `<div class="empty">${nt.error ? esc(nt.error) : "Loading notes…"}</div>`; nt.refresh(); return; }
  // the search and the new-note box are built once and kept, so a sync never drops what is being typed
  if (!$("#notesRoot", main)) {
    main.innerHTML = `<div id="notesRoot">
      <div class="n-top">
        <div class="filters"><div class="q"><input type="search" id="nQ" placeholder="Search notes…" aria-label="Search notes"
          autocomplete="off" spellcheck="false" enterkeyhint="search"><button type="button" id="nQClear" class="hidden" aria-label="Clear search">✕</button></div></div>
        <form id="nNew" class="n-new" data-c="" data-pin="">
          <div class="n-mhead"><input type="text" id="nNewTitle" class="n-title" placeholder="Title" autocomplete="off" enterkeyhint="next">
            ${ntPinBtn('id="nNewPin"', false)}</div>
          <textarea id="nNewText" placeholder="Take a note…" rows="1"></textarea>
          <div class="n-tools">${ntDots("")}<div class="spacer"></div><button type="submit" class="primary">Close</button></div>
        </form>
      </div>
      <div id="nList"></div></div>`;
    $("#nQ").value = nt.q;
  }
  ntFill();
}
function ntFill() {
  const el = $("#nList"); if (!el) return;
  $("#nNew").classList.toggle("hidden", nt.archive);
  $("#nQClear").classList.toggle("hidden", !nt.q);
  nt.cols = ntColCount();
  const all = nt.data.notes.filter((n) => !!n.archived === nt.archive), list = all.filter(ntMatch);
  const pinned = list.filter((n) => n.pinned), others = list.filter((n) => !n.pinned);
  el.innerHTML = !all.length
    ? `<div class="empty n-empty">${nt.archive ? "No archived notes. Archive a note to keep it out of the way without deleting it." : "No notes yet. Type one in the box above."}</div>`
    : !list.length ? `<div class="empty n-empty">No notes match “${esc(nt.q.trim())}”.</div>`
    : nt.archive || !pinned.length ? ntGrid(list)
    : `<div class="n-label">Pinned</div>${ntGrid(pinned)}${others.length ? `<div class="n-label">Others</div>${ntGrid(others)}` : ""}`;
}
addEventListener("resize", () => { if (state.view === "notes" && nt.data && ntColCount() !== nt.cols) ntFill(); });
const ntGrow = (ta) => { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; };

// ---- the new-note box ----
function ntSaveNew() {
  const f = $("#nNew"); if (!f) return;
  const title = $("#nNewTitle").value.trim(), text = $("#nNewText").value.replace(/\s+$/, "");
  const note = { id: uid(), title, text, color: f.dataset.c, pinned: f.dataset.pin === "1", archived: false, created: now(), updated: now() };
  $("#nNewTitle").value = ""; $("#nNewText").value = ""; ntGrow($("#nNewText"));
  f.classList.remove("open"); ntSetColor(f, ""); ntSetPin($("#nNewPin"), false); f.dataset.pin = "";
  if (title || text.trim()) ntOp({ kind: "add", note }, `add ${ntName(title, text)}`);
}
function ntSetColor(box, c) {
  box.dataset.c = c;
  box.querySelectorAll("[data-ncolor]").forEach((d) => d.setAttribute("aria-pressed", d.dataset.ncolor === c));
}
function ntSetPin(btn, on) { btn.setAttribute("aria-pressed", on); btn.title = on ? "Unpin" : "Pin"; btn.setAttribute("aria-label", btn.title); }

// ---- the editor ----
function ntOpen(id) {
  const n = ntNote(id); if (!n) return;
  nt.open = id;
  $("#modalRoot").innerHTML = `<div class="scrim" id="nScrim"><div class="modal note-modal" data-c="${esc(n.color || "")}" role="dialog" aria-label="Note">
      <div class="n-mhead"><input type="text" id="nEdTitle" class="n-title" value="${esc(n.title)}" placeholder="Title" autocomplete="off">
        ${n.archived ? "" : ntPinBtn('id="nEdPin"', !!n.pinned)}</div>
      <textarea id="nEdText" placeholder="Note">${esc(n.text)}</textarea>
      <div class="n-tools">${ntDots(n.color)}</div>
      <footer><span class="muted">Edited ${esc((n.updated || n.created || "").slice(0, 10))}</span><div class="spacer"></div>
        <button type="button" id="nEdArchive">${n.archived ? "Unarchive" : "Archive"}</button>
        <button type="button" class="danger" id="nEdDelete">Delete</button>
        <button type="button" class="primary" id="nEdClose">Close</button></footer>
    </div></div>`;
  ntGrow($("#nEdText"));
}
// save what was typed in the open note (a note left with nothing in it is deleted, like an empty new one is never made)
function ntCommit() {
  const n = ntNote(nt.open), t = $("#nEdTitle"), x = $("#nEdText");
  if (!n || !t || !x) return;
  const title = t.value.trim(), text = x.value.replace(/\s+$/, "");
  if (!title && !text.trim()) { ntOp({ kind: "del", ids: [n.id] }, `delete empty ${ntName(n.title, n.text)}`); return; }
  if (title !== n.title || text !== n.text) ntOp({ kind: "set", id: n.id, patch: { title, text } }, `edit ${ntName(title, text)}`);
}
function ntClose(commit = true) {
  if (commit) ntCommit();
  nt.open = null; $("#modalRoot").innerHTML = ""; render();
}

// ---- events ----
document.addEventListener("click", (e) => {
  if (state.view !== "notes" || !nt.data) return;
  const t = e.target, f = $("#nNew");
  // editor
  if (nt.open) {
    const n = ntNote(nt.open), m = $(".note-modal");
    if (!n || !m) return;
    if (t.id === "nScrim" || t.closest("#nEdClose")) { ntClose(); return; }
    const dot = t.closest("[data-ncolor]");
    if (dot && dot.dataset.ncolor !== (n.color || "")) { ntCommit(); ntOp({ kind: "set", id: n.id, patch: { color: dot.dataset.ncolor } }, `color ${ntName(n.title, n.text)}`); ntSetColor(m, dot.dataset.ncolor); return; }
    if (t.closest("#nEdPin")) { ntCommit(); ntOp({ kind: "set", id: n.id, patch: { pinned: !n.pinned } }, `${n.pinned ? "unpin" : "pin"} ${ntName(n.title, n.text)}`); ntSetPin($("#nEdPin"), !!ntNote(n.id)?.pinned); return; }
    if (t.closest("#nEdArchive")) { ntCommit(); const a = !n.archived; ntOp({ kind: "set", id: n.id, patch: { archived: a, pinned: false } }, `${a ? "archive" : "unarchive"} ${ntName(n.title, n.text)}`); ntClose(false); return; }
    if (t.closest("#nEdDelete")) { ntOp({ kind: "del", ids: [n.id] }, `delete ${ntName(n.title, n.text)}`); ntClose(false); return; }
    return;
  }
  // new-note box: a click anywhere else saves it and folds it back
  if (f?.classList.contains("open") && !t.closest("#nNew")) ntSaveNew();
  if (t.closest("#nNew")) {
    const dot = t.closest("[data-ncolor]"); if (dot) { ntSetColor(f, dot.dataset.ncolor); return; }
    if (t.closest("#nNewPin")) { const on = f.dataset.pin !== "1"; f.dataset.pin = on ? "1" : ""; ntSetPin($("#nNewPin"), on); }
    return;
  }
  if (t.closest("#nQClear")) { nt.q = ""; $("#nQ").value = ""; ntFill(); $("#nQ").focus(); return; }
  const pin = t.closest("[data-npin]");
  if (pin) { const n = ntNote(pin.dataset.npin); if (n) ntOp({ kind: "set", id: n.id, patch: { pinned: !n.pinned } }, `${n.pinned ? "unpin" : "pin"} ${ntName(n.title, n.text)}`); return; }
  const card = t.closest("[data-note]");
  if (card) ntOpen(card.dataset.note);
});
document.addEventListener("focusin", (e) => { if (e.target.closest?.("#nNew")) $("#nNew").classList.add("open"); });
document.addEventListener("input", (e) => {
  if (e.target.id === "nNewText" || e.target.id === "nEdText") ntGrow(e.target);
  if (e.target.id === "nQ") { nt.q = e.target.value; ntFill(); }
});
document.addEventListener("submit", (e) => { if (e.target.id === "nNew") { e.preventDefault(); ntSaveNew(); document.activeElement?.blur(); } });
// before the app's own keys: Esc saves and closes the note (the app's Esc would just drop the editor)
document.addEventListener("keydown", (e) => {
  if (state.view !== "notes") return;
  if (e.key === "Escape" && nt.open) { e.preventDefault(); e.stopPropagation(); ntClose(); return; }
  if (e.key === "Escape" && e.target.closest?.("#nNew")) { e.preventDefault(); e.stopPropagation(); ntSaveNew(); e.target.blur(); return; }
  if (e.key === "Escape" && e.target.id === "nQ") { e.stopPropagation(); if (nt.q) { nt.q = ""; e.target.value = ""; ntFill(); } else e.target.blur(); return; }
  if (e.key === "Enter" && e.target.id === "nNewTitle") { e.preventDefault(); $("#nNewText").focus(); return; }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("#main .note")) { e.preventDefault(); ntOpen(e.target.dataset.note); }
}, true);
