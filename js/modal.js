// The ticket modal.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ ticket modal ============
function openTicket(id) { state.openId = id; renderModal(); }
function closeModal() {
  commitText();
  state.openId = null; $("#modalRoot").innerHTML = ""; render();
}
function commitText() {
  const t = byId(state.openId), m = $("#modalRoot .modal[data-id]");
  if (!t || !m) return;
  const title = $(".title", m).value.trim(), desc = $("textarea", m).value;
  const patch = {};
  if (title && title !== t.title) patch.title = title;
  if (desc !== (t.description || "")) patch.description = desc;
  if (Object.keys(patch).length) update(t.id, patch, "edited");
}

function renderModal() {
  const t = byId(state.openId);
  if (!t) { state.openId = null; $("#modalRoot").innerHTML = ""; return; }
  const root = $("#modalRoot");
  const existing = $(".modal", root);
  // keep what the user is typing if a sync re-render happens
  const keep = existing && +existing.dataset.id === t.id
    ? { title: $(".title", existing).value, desc: $("textarea", existing).value, focus: document.activeElement?.className } : null;
  const kids = t.type === "epic" ? childrenOf(t.id) : [];
  root.innerHTML = `
    <div class="scrim" id="scrim"><div class="modal" data-id="${t.id}">
      <div style="display:flex;align-items:center;gap:8px">${mark(t.type)}<span class="muted id">#${t.id}${t.archived ? " · archived" : ""}</span>
        <div class="spacer"></div><button id="closeBtn" title="Close (Esc)">✕</button></div>
      <input class="title" type="text" value="${esc(keep?.title ?? t.title)}" placeholder="Title">
      <div class="fields">
        <div class="seg" id="statusSeg">${STATUSES.map(([s, l]) => `<button data-s="${s}" class="${t.status === s ? "on" : ""}">${l}</button>`).join("")}</div>
        <select id="typeSel">${TYPES.map(([v, l]) => `<option value="${v}" ${t.type === v ? "selected" : ""}>${l}</option>`).join("")}</select>
        ${t.type === "epic" ? "" : `<select id="epicSel"><option value="">No epic</option>${epics().map((e) =>
          `<option value="${e.id}" ${t.epic === e.id ? "selected" : ""}>${esc(e.title)}</option>`).join("")}</select>`}
        ${t.type === "epic" ? "" : `<select id="prioSel" title="Priority (1 = highest)">${prioOptions(t.priority ?? null)}</select>`}
        ${t.type === "epic" ? "" : dueBtn("ticket:" + t.id, t.due)}
      </div>
      <textarea placeholder="Description, notes, links…">${esc(keep?.desc ?? t.description ?? "")}</textarea>
      ${t.type === "epic" ? `<div class="children list"><label class="f">${kids.length} ticket${kids.length === 1 ? "" : "s"} in this epic</label>
        ${kids.map((k) => `<div class="row" data-open="${k.id}">${mark(k.type)}<div class="t">${esc(k.title)}</div><span class="pill" data-s="${k.status}">${STATUS_LABEL[k.status]}</span></div>`).join("")}</div>` : ""}
      <footer><span class="muted">Created ${t.created.slice(0, 10)} · Updated ${t.updated.slice(0, 10)}</span><div class="spacer"></div>
        ${t.archived
          ? `<button id="restoreBtn">Restore</button><button class="danger" id="deleteBtn">Delete</button>`
          : `<button id="archiveBtn" title="${t.type === "epic" ? "Archives the epic and its tickets" : "Hide it in the archive"}">Archive</button>`}
      </footer>
    </div></div>`;
  const m = $(".modal", root);
  if (keep?.focus === "title") $(".title", m).focus();
  $("#scrim").onclick = (e) => { if (e.target.id === "scrim") closeModal(); };
  $("#closeBtn").onclick = closeModal;
  $(".title", m).onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); commitText(); } };
  $(".title", m).onblur = commitText;
  $("textarea", m).onblur = commitText;
  $("#statusSeg").onclick = (e) => {
    const b = e.target.closest("[data-s]");
    if (b && b.dataset.s !== t.status) { commitText(); update(t.id, { status: b.dataset.s }, `→ ${STATUS_LABEL[b.dataset.s]}`); }
  };
  $("#typeSel").onchange = (e) => {
    if (t.type === "epic" && kids.length && !confirm("This epic's tickets will no longer belong to an epic. Continue?")) { e.target.value = "epic"; return; }
    commitText(); update(t.id, { type: e.target.value }, `type → ${e.target.value}`);
  };
  $("#epicSel")?.addEventListener("change", (e) => { commitText(); update(t.id, { epic: e.target.value ? +e.target.value : null }, "epic changed"); });
  $("#prioSel")?.addEventListener("change", (e) => {
    const p = e.target.value ? +e.target.value : null;
    commitText(); update(t.id, { priority: p }, p ? `priority → P${p}` : "priority cleared");
  });
  $("#archiveBtn")?.addEventListener("click", () => { commitText(); op({ kind: "archive", ids: [t.id], value: true }, `Archive #${t.id}`); closeModal(); });
  $("#restoreBtn")?.addEventListener("click", () => op({ kind: "archive", ids: [t.id], value: false }, `Restore #${t.id}`));
  $("#deleteBtn")?.addEventListener("click", () => {
    if (confirm(`Delete #${t.id} for good?`)) { op({ kind: "delete", ids: [t.id] }, `Delete #${t.id}`); closeModal(); }
  });
}
