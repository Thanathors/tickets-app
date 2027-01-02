// Wiki section (wiki.json: design notes per project, in pages and sub-pages, with linked tickets; synced through the shared store).
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ wiki ============
// wiki.json next to tickets.json. The order of the array is the order in the tree:
// { version: 1, projects: [{ id, name, created }], pages: [{ id, project, parent: id|null, title, body, created, updated }] }
// A ticket names the pages it is linked to (t.pages, in tickets.json): page ids never change, ticket numbers can.
const wikiPath = () => cfg.path.replace(/[^/]*$/, "wiki.json");
const wkNormal = (d) => ({ version: 1, ...(d || {}), projects: Array.isArray(d?.projects) ? d.projects : [],
  pages: Array.isArray(d?.pages) ? d.pages : [] });
const wk = Object.assign(syncedFile({
  name: "wiki", path: wikiPath, apply: wkApply, normal: wkNormal,
  onChange: () => { if (state.view === "wiki" || state.openId != null) render(); },
  onError: () => { if (state.view === "wiki" && !wk.data) render(); },
}), {
  open: localStorage.getItem("wiki.open"), editing: false, base: null,
  project: localStorage.getItem("wiki.project"), naming: null,  // naming: "new", or the id of the project being renamed
  last: JSON.parse(localStorage.getItem("wiki.last") || "{}"),  // the page last open in each project
  folded: new Set(JSON.parse(localStorage.getItem("wiki.folded") || "[]")),
});
const wkPages = () => wk.data?.pages ?? [];
const wkPage = (id) => wkPages().find((p) => p.id === id);
const wkProjects = () => wk.data?.projects ?? [];
const wkProject = (id) => wkProjects().find((x) => x.id === id);
// the project a page is in (the first one, if its own is gone), and the one being shown
const wkProjectOf = (p) => wkProject(p.project) ? p.project : wkProjects()[0]?.id ?? null;
const wkCurrent = () => wkProject(wk.project) ? wk.project : wkProjects()[0]?.id ?? null;
// the sub-pages of a page; with no page, the top pages of a project
const wkKids = (id, project = wkCurrent()) => wkPages().filter((p) => id ? p.parent === id : !wkPage(p.parent) && wkProjectOf(p) === project);
const wkTitle = (p) => p.title || "Untitled";
// the page and everything under it
const wkBranch = (id) => [id, ...wkKids(id).flatMap((k) => wkBranch(k.id))];
// from the top page down to this one
function wkTrail(p) {
  const out = [], seen = new Set();
  for (; p && !seen.has(p.id); p = wkPage(p.parent)) { out.unshift(p); seen.add(p.id); }
  return out;
}
// every page in tree order, with its depth (for the pickers)
const wkFlat = (project = wkCurrent(), parent = null, depth = 0) =>
  wkKids(parent, project).flatMap((p) => [{ p, depth }, ...wkFlat(project, p.id, depth + 1)]);
const wkOption = ({ p, depth }, sel) => `<option value="${esc(p.id)}" ${p.id === sel ? "selected" : ""}>${"\u00a0\u00a0".repeat(depth)}${esc(wkTitle(p))}</option>`;

// ops: add {page, before?}, set {id, patch}, del {ids}, addProject {project, before?}, renameProject {id, name}, delProject {id}
function wkApply(d, o) {
  const page = (id) => d.pages.find((p) => p.id === id);
  switch (o.kind) {
    case "add": if (!page(o.page.id)) {
      const i = d.pages.findIndex((p) => p.id === o.before);
      i < 0 ? d.pages.push({ ...o.page }) : d.pages.splice(i, 0, { ...o.page });
    } break;
    case "set": { const p = page(o.id); if (p) Object.assign(p, o.patch, { updated: o.at }); break; }
    case "del": d.pages = d.pages.filter((p) => !o.ids.includes(p.id)); break;
    case "addProject": if (!d.projects.some((x) => x.id === o.project.id)) {
      const i = d.projects.findIndex((x) => x.id === o.before);
      i < 0 ? d.projects.push({ ...o.project }) : d.projects.splice(i, 0, { ...o.project });
    } break;
    case "renameProject": { const x = d.projects.find((x) => x.id === o.id); if (x) x.name = o.name; break; }
    // pages added to it on another device meanwhile go too
    case "delProject": d.projects = d.projects.filter((x) => x.id !== o.id); d.pages = d.pages.filter((p) => p.project !== o.id); break;
  }
}

// ---- changes and undo (deleting and moving can be undone; text boxes keep their own undo) ----
const wkUndoStack = [];
function wkChange(o, message, undo) {
  wk.change(o, "Wiki: " + message);
  if (!undo) return;
  wkUndoStack.push({ label: message, ops: undo });
  if (wkUndoStack.length > 50) wkUndoStack.shift();
  showToast(message[0].toUpperCase() + message.slice(1), wkUndo);
}
function wkUndo() {
  const u = wkUndoStack.pop();
  if (!u || !wk.data) return;
  u.ops.forEach((o, i) => wk.add(o, i ? "" : `Wiki: Undo: ${u.label}`));
  wk.save();
  showToast(`Undone: ${u.label}`);
}
function wkDelete(id) {
  const p = wkPage(id); if (!p) return;
  const ids = wkBranch(id), subs = ids.length - 1;
  if (!confirm(`Delete "${wkTitle(p)}"${subs ? ` and its ${subs} sub-page${subs === 1 ? "" : "s"}` : ""}? Linked tickets are kept.`)) return;
  // put back last to first, so each one finds the page that followed it
  const all = wkPages(), back = all.map((x, i) => ({ x, next: all[i + 1]?.id }))
    .filter(({ x }) => ids.includes(x.id)).reverse().map(({ x, next }) => ({ kind: "add", page: { ...x }, before: next }));
  wk.editing = false;
  wkShow(wkPage(p.parent) ? p.parent : null);
  wkChange({ kind: "del", ids }, `delete ${wkTitle(p)}`, back);
}
function wkNew(parent) {
  if (!wk.data || !wkCurrent()) return;
  wkDone();
  const page = { id: uid(), project: parent ? wkProjectOf(wkPage(parent)) : wkCurrent(), parent, title: "", body: "", created: now(), updated: now() };
  if (parent) wkFold(parent, false);
  wk.open = page.id; localStorage.setItem("wiki.open", page.id);
  wk.editing = true;
  wkChange({ kind: "add", page }, "new page");
  $("#wkTitle")?.focus();
}

// save what was typed (only what differs from what the boxes were filled with, so an untouched box never
// overwrites what another device wrote in the meantime)
function wkCommit() {
  const t = $("#wkTitle"), x = $("#wkText");
  if (!wk.editing || !t || !x || !wk.base || !wkPage(wk.base.id)) return;
  const title = t.value.trim(), body = x.value.replace(/\s+$/, ""), patch = {};
  if (title !== wk.base.title) patch.title = title;
  if (body !== wk.base.body) patch.body = body;
  if (!Object.keys(patch).length) return;
  Object.assign(wk.base, patch);
  wkChange({ kind: "set", id: wk.base.id, patch }, `edit ${title || "Untitled"}`);
}
// leave edit mode, keeping what was typed
function wkDone() {
  if (!wk.editing) return;
  wkCommit();
  wk.editing = false; wk.base = null;
}
function wkUse(project) {
  wk.project = project;
  project ? localStorage.setItem("wiki.project", project) : localStorage.removeItem("wiki.project");
}
// another project: on a wide screen back to the page that was open there, on a phone to its list
function wkSwitch(id) {
  wkShow(wk.open);  // remember the page being left, even one that was open since start-up
  wkDone(); wkUse(id); wk.naming = null;
  const p = wkPage(wk.last[id]);
  wkShow(innerWidth > 720 && p && wkProjectOf(p) === id ? p.id : null);
  render();
}
function wkSaveProject(name) {
  const x = wkProject(wk.naming);
  if (wk.naming === "new") {
    const project = { id: uid(), name, created: now() };
    wkDone(); wkUse(project.id); wkShow(null); wk.naming = null;
    wkChange({ kind: "addProject", project }, `new project ${name}`);
  } else {
    wk.naming = null;
    if (x && name !== x.name) wkChange({ kind: "renameProject", id: x.id, name }, `rename ${x.name} → ${name}`); else render();
  }
}
function wkDeleteProject(id) {
  const x = wkProject(id); if (!x) return;
  const pages = wkPages().filter((p) => wkProjectOf(p) === id);
  if (!confirm(`Delete the project "${x.name}"${pages.length ? ` and its ${pages.length} page${pages.length === 1 ? "" : "s"}` : ""}? Linked tickets are kept.`)) return;
  const all = wkPages(), i = wkProjects().indexOf(x);
  const back = [{ kind: "addProject", project: { ...x }, before: wkProjects()[i + 1]?.id },
    ...all.map((p, j) => ({ p, next: all[j + 1]?.id })).filter(({ p }) => pages.includes(p)).reverse()
      .map(({ p, next }) => ({ kind: "add", page: { ...p }, before: next }))];
  wk.editing = false; wk.naming = null; wkShow(null); wkUse(null);
  // pages that only fell into this project (theirs is gone) are named one by one
  wk.add({ kind: "del", ids: pages.map((p) => p.id) }, "");
  wkChange({ kind: "delProject", id }, `delete project ${x.name}`, back);
}
function wkShow(id) {
  wk.open = id || null;
  if (id && wkPage(id)) { wk.last[wkProjectOf(wkPage(id))] = id; localStorage.setItem("wiki.last", JSON.stringify(wk.last)); }
  id ? localStorage.setItem("wiki.open", id) : localStorage.removeItem("wiki.open");
}
function wkGo(id) {
  wkDone(); wkShow(id); wk.naming = null;
  if (wkPage(id)) wkUse(wkProjectOf(wkPage(id)));
  wkTrail(wkPage(id)).slice(0, -1).forEach((p) => wkFold(p.id, false));
  if (state.view !== "wiki") setView("wiki"); else render();
  scrollTo(0, 0);
}
function wkFold(id, on) {
  on ? wk.folded.add(id) : wk.folded.delete(id);
  localStorage.setItem("wiki.folded", JSON.stringify([...wk.folded]));
}
// the phone's back button: out of the editor, then up to the page above, then the list
function wkBack() {
  if (wk.editing) { wkDone(); render(); return true; }
  const p = wkPage(wk.open);
  if (!p) return false;
  wkGo(wkPage(p.parent) ? p.parent : null);
  return true;
}

// ---- a little markdown: # headings, - and 1. lists, ``` code, **bold**, *italic*, `code`, links ----
const wkInline = (s) => esc(s).split(/(`[^`]+`)/).map((part) => part.length > 1 && part.startsWith("`") ? `<code>${part.slice(1, -1)}</code>`
  : part.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*\s][^*]*)\*/g, "<em>$1</em>")
    .replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)\]]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`)).join("");
function wkMarkdown(text) {
  const out = []; let para = [], list = null, code = null;
  const end = () => {
    if (para.length) out.push(`<p>${para.map(wkInline).join("\n")}</p>`);
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${wkInline(i)}</li>`).join("")}</${list.tag}>`);
    para = []; list = null;
  };
  for (const line of text.split("\n")) {
    if (/^```/.test(line)) { if (code) { out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`); code = null; } else { end(); code = []; } continue; }
    if (code) { code.push(line); continue; }
    const head = /^(#{1,3}) +(.*)/.exec(line), item = /^\s*([-*]|\d+[.)]) +(.*)/.exec(line);
    if (head) { end(); const n = head[1].length + 2; out.push(`<h${n}>${wkInline(head[2])}</h${n}>`); }
    else if (item) {
      const tag = /\d/.test(item[1]) ? "ol" : "ul";
      if (para.length || (list && list.tag !== tag)) end();
      (list ||= { tag, items: [] }).items.push(item[2]);
    } else if (!line.trim()) end();
    else { if (list) end(); para.push(line); }
  }
  if (code) out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
  end();
  return out.join("");
}

// ---- rendering ----
const wkTickets = (pageId) => tickets().filter((t) => !t.archived && t.pages?.includes(pageId))
  .sort((a, b) => (a.status === "resolved") - (b.status === "resolved") || byPriority(a, b));
// the project picker above the tree, or the box that names one
function wkProjectHtml() {
  if (wk.naming) {
    const x = wkProject(wk.naming);
    return `<form class="wk-bar" id="wkProjectForm"><input type="text" id="wkProjectName" value="${esc(x?.name ?? "")}" placeholder="Project name" autocomplete="off" enterkeyhint="done">
      <button class="primary">${x ? "Save" : "Create"}</button><button type="button" data-wkcancel>Cancel</button>
      ${x ? `<button type="button" class="danger" data-wkdelproject="${esc(x.id)}">Delete</button>` : ""}</form>`;
  }
  const cur = wkCurrent();
  return `<div class="wk-bar">${cur ? `<select id="wkProjectSel" aria-label="Project">${wkProjects().map((x) =>
      `<option value="${esc(x.id)}" ${x.id === cur ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
      <button type="button" data-wkname="${esc(cur)}" title="Rename or delete the project" aria-label="Rename or delete the project">✎</button>` : ""}
    <button type="button" data-wkname="new">New project</button></div>`;
}
function wkTreeHtml(parent) {
  return wkKids(parent).map((p) => {
    const kids = wkKids(p.id).length, shut = wk.folded.has(p.id);
    return `<li><div class="wk-node">${kids ? `<button type="button" class="wk-fold" data-wkfold="${esc(p.id)}" aria-expanded="${!shut}"
        aria-label="${shut ? "Show" : "Hide"} sub-pages">${shut ? "▸" : "▾"}</button>` : `<span class="wk-fold"></span>`}
      <button type="button" class="wk-link ${p.id === wk.open ? "on" : ""}" data-wk="${esc(p.id)}">${esc(wkTitle(p))}</button></div>
      ${kids && !shut ? `<ul>${wkTreeHtml(p.id)}</ul>` : ""}</li>`;
  }).join("");
}
// only touch the DOM when something changed, so a sync never disturbs a click or an open picker
function wkSet(el, html) { if (el.wkHtml !== html) { el.innerHTML = html; el.wkHtml = html; return true; } return false; }

function renderWiki(main) {
  if (!wk.data) { main.innerHTML = `<div class="empty">${wk.error ? esc(wk.error) : "Loading the wiki…"}</div>`; wk.refresh(); return; }
  if (!$("#wikiRoot", main)) {
    main.innerHTML = `<div class="wk" id="wikiRoot">
      <aside class="wk-side"><div id="wkProj"></div><ul class="wk-tree" id="wkTree"></ul><button type="button" class="primary" id="wkNewPage" data-wknew="">New page</button></aside>
      <div class="wk-main"><button type="button" class="wk-back" data-wk="">← All pages</button>
        <div class="wk-page" id="wkPage"><div id="wkTop"></div><div id="wkContent"></div><div id="wkLinked"></div></div></div></div>`;
  }
  const p = wkPage(wk.open);
  if (wk.open && !p && !wk.busy) { wk.editing = false; wkShow(null); }
  if (p && wkProjectOf(p) !== wkCurrent()) wkUse(wkProjectOf(p));
  $("#wikiRoot").classList.toggle("open", !!p);
  wkSet($("#wkProj"), wkProjectHtml());
  $("#wkNewPage").classList.toggle("hidden", !wkCurrent());
  wkSet($("#wkTree"), !wkCurrent() ? "" : wkTreeHtml(null) || `<li class="empty">No pages yet.</li>`);
  const top = $("#wkTop"), content = $("#wkContent"), linked = $("#wkLinked");
  if (!p) {
    wkSet(top, ""); wkSet(linked, "");
    wkSet(content, `<div class="empty">${!wkCurrent() ? "Design notes live here. Start with “New project”."
      : wkKids(null).length ? "Pick a page on the left." : "No pages in this project yet. Start with “New page”."}</div>`);
    return;
  }
  const trail = wkTrail(p).slice(0, -1);
  const crumbs = trail.length ? `<div class="wk-crumbs">${trail.map((a) => `<button type="button" data-wk="${esc(a.id)}">${esc(wkTitle(a))}</button>`).join("›")}</div>` : "";
  if (wk.editing) {
    wkSet(top, crumbs);
    const t = $("#wkTitle");
    if (!t || wk.base?.id !== p.id) {
      wk.base = { id: p.id, title: p.title, body: p.body };
      content.wkHtml = null;
      content.innerHTML = `<div class="wk-edit">
        <input type="text" id="wkTitle" value="${esc(p.title)}" placeholder="Page title" autocomplete="off" enterkeyhint="next">
        <textarea id="wkText" placeholder="Design notes…&#10;&#10;# Heading&#10;- list item&#10;**bold**">${esc(p.body)}</textarea>
        <div class="wk-bar"><label for="wkParent" class="muted">Inside</label><select id="wkParent"></select>
          <div class="spacer"></div><button type="button" class="danger" data-wkdel="${esc(p.id)}">Delete page</button>
          <button type="button" class="primary" data-wkdone>Done</button></div></div>`;
    } else {
      // another device changed a box that wasn't typed in: show its text
      for (const [el, key] of [[t, "title"], [$("#wkText"), "body"]])
        if (el.value === wk.base[key] && p[key] !== wk.base[key]) el.value = wk.base[key] = p[key];
    }
    const own = new Set(wkBranch(p.id)), parent = $("#wkParent");
    if (document.activeElement !== parent)
      wkSet(parent, `<option value="">Top level</option>` + wkFlat().filter((x) => !own.has(x.p.id)).map((x) => wkOption(x, p.parent)).join(""));
  } else {
    wkSet(top, `${crumbs}<div class="wk-head"><h2>${esc(wkTitle(p))}</h2>
      <button type="button" data-wkedit>Edit</button><button type="button" data-wknew="${esc(p.id)}">Add sub-page</button></div>`);
    const kids = wkKids(p.id);
    wkSet(content, `<div class="wk-body">${p.body ? wkMarkdown(p.body) : `<p class="muted">Nothing written yet.</p>`}</div>
      ${kids.length ? `<div class="wk-pages"><label class="f">Sub-pages</label><div class="wk-bar">${kids.map((k) =>
        `<button type="button" data-wk="${esc(k.id)}">${esc(wkTitle(k))}</button>`).join("")}</div></div>` : ""}`);
  }
  wkFillTickets(linked, p);
}

function wkFillTickets(el, p) {
  const list = wkTickets(p.id);
  const others = tickets().filter((t) => !t.archived && !t.pages?.includes(p.id)).sort((a, b) => b.id - a.id);
  const old = $("#wkNewTitle", el);
  const keep = old && old.closest("form").dataset.page === p.id
    ? { title: old.value, type: $("#wkNewType").value, prio: $("#wkNewPrio").value, focus: document.activeElement === old } : null;
  if (document.activeElement?.id === "wkLink") return;
  const changed = wkSet(el, !tk.data ? `<div class="wk-tickets"><div class="empty">Loading tickets…</div></div>` : `<div class="wk-tickets">
    <label class="f">Tickets</label>
    ${list.length ? `<div class="list">${list.map((t) => `<div class="row" data-open="${t.id}">${mark(t.type)}
      <div class="t"><div>${esc(t.title)}</div><div class="sub">#${t.id}${t.priority ? ` · P${t.priority}` : ""}</div></div>
      <span class="pill" data-s="${t.status}">${STATUS_LABEL[t.status]}</span>
      <button type="button" data-wkunlink="${t.id}" title="Unlink from this page" aria-label="Unlink #${t.id}">✕</button></div>`).join("")}</div>`
      : `<div class="empty">No tickets linked to this page.</div>`}
    <form class="add" id="wkNewTicket" data-page="${esc(p.id)}">
      <select id="wkNewType" aria-label="Type"><option value="task">Task</option><option value="bug">Bug</option></select>
      <select id="wkNewPrio" aria-label="Priority">${prioOptions(null, "No prio")}</select>
      <input type="text" id="wkNewTitle" placeholder="New ticket from this page…" autocomplete="off" enterkeyhint="done">
      <button class="primary">Create</button></form>
    ${others.length ? `<select id="wkLink" aria-label="Link an existing ticket"><option value="">Link an existing ticket…</option>${others.map((t) =>
      `<option value="${t.id}">#${t.id} ${esc(t.title.slice(0, 60))}</option>`).join("")}</select>` : ""}</div>`);
  if (changed && keep && $("#wkNewTitle", el)) {
    $("#wkNewTitle").value = keep.title; $("#wkNewType").value = keep.type; $("#wkNewPrio").value = keep.prio;
    if (keep.focus) $("#wkNewTitle").focus();
  }
}

// ---- linking ----
function wkLinkTicket(id, pageId, value) {
  const p = wkPage(pageId);
  op({ kind: "link", id, page: pageId, value }, `${value ? "Link" : "Unlink"} #${id} ${value ? "to" : "from"} ${p ? wkTitle(p) : "a page"}`);
}
// the ticket's side of it, in the ticket modal
function wkModalHtml(t) {
  if (!wk.data) { if (!wk.busy && !wk.error) wk.refresh(); return ""; }
  if (!wkPages().length) return "";
  const linked = (t.pages || []).map(wkPage).filter(Boolean);
  const others = wkProjects().map((x) => ({ name: x.name, pages: wkFlat(x.id).filter((y) => !t.pages?.includes(y.p.id)) })).filter((x) => x.pages.length);
  return `<div class="wk-chips">${linked.map((p) => `<span class="wk-chip"><button type="button" data-wkpage="${esc(p.id)}" title="Open the page">${esc(wkTitle(p))}</button>
    <button type="button" data-wkdrop="${esc(p.id)}" aria-label="Unlink ${esc(wkTitle(p))}">✕</button></span>`).join("")}
    ${others.length ? `<select id="pageSel" aria-label="Link to a wiki page"><option value="">Link to a wiki page…</option>${others.map((x) =>
      `<optgroup label="${esc(x.name)}">${x.pages.map((y) => wkOption(y)).join("")}</optgroup>`).join("")}</select>` : ""}</div>`;
}
function wkModalWire(t) {
  $("#pageSel")?.addEventListener("change", (e) => { if (e.target.value) { commitText(); wkLinkTicket(t.id, e.target.value, true); } });
  document.querySelectorAll("#modalRoot [data-wkdrop]").forEach((b) => b.onclick = () => { commitText(); wkLinkTicket(t.id, b.dataset.wkdrop, false); });
  document.querySelectorAll("#modalRoot [data-wkpage]").forEach((b) => b.onclick = () => { closeModal(); wkGo(b.dataset.wkpage); });
}

// ---- events ----
document.addEventListener("click", (e) => {
  if (state.view !== "wiki" || !wk.data || e.target.closest("#modalRoot")) return;
  const t = e.target;
  const unlink = t.closest("[data-wkunlink]");
  if (unlink) { wkLinkTicket(+unlink.dataset.wkunlink, wk.open, false); return; }
  const fold = t.closest("[data-wkfold]");
  if (fold) { wkFold(fold.dataset.wkfold, !wk.folded.has(fold.dataset.wkfold)); render(); return; }
  const name = t.closest("[data-wkname]");
  if (name) { wk.naming = name.dataset.wkname; render(); const i = $("#wkProjectName"); i?.focus(); i?.select(); return; }
  if (t.closest("[data-wkcancel]")) { wk.naming = null; render(); return; }
  const drop = t.closest("[data-wkdelproject]");
  if (drop) { wkDeleteProject(drop.dataset.wkdelproject); return; }
  const make = t.closest("[data-wknew]");
  if (make) { wkNew(make.dataset.wknew || null); return; }
  const go = t.closest("[data-wk]");
  if (go) { wkGo(go.dataset.wk || null); return; }
  if (t.closest("[data-wkedit]")) { wk.editing = true; wk.base = null; render(); return; }
  if (t.closest("[data-wkdone]")) { wkDone(); render(); return; }
  const del = t.closest("[data-wkdel]");
  if (del) wkDelete(del.dataset.wkdel);
}, true);  // before the app's own click handling: the ✕ on a ticket row must not also open the ticket
document.addEventListener("click", (e) => { if (e.target.closest("[data-wkunlink]")) e.stopImmediatePropagation(); }, true);
document.addEventListener("change", (e) => {
  if (e.target.id === "wkProjectSel") { const id = e.target.value; e.target.blur(); wkSwitch(id); return; }
  if (e.target.id === "wkLink" && e.target.value) { const id = +e.target.value; e.target.blur(); wkLinkTicket(id, wk.open, true); }
  if (e.target.id === "wkParent") {
    const p = wkPage(wk.open); if (!p) return;
    wkCommit();
    const parent = e.target.value || null;
    e.target.blur();
    if (parent) wkFold(parent, false);
    wkChange({ kind: "set", id: p.id, patch: { parent } }, `move ${wkTitle(p)}`, [{ kind: "set", id: p.id, patch: { parent: p.parent } }]);
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "wkProjectForm") {
    e.preventDefault();
    const name = $("#wkProjectName").value.trim();
    name ? wkSaveProject(name) : $("#wkProjectName").focus();
    return;
  }
  if (e.target.id !== "wkNewTicket") return;
  e.preventDefault();
  const title = $("#wkNewTitle").value.trim(); if (!title) { $("#wkNewTitle").focus(); return; }
  const type = $("#wkNewType").value, priority = $("#wkNewPrio").value ? +$("#wkNewPrio").value : null;
  $("#wkNewTitle").value = "";
  createTicket({ type, title, priority, pages: [e.target.dataset.page] });
  $("#wkNewTitle")?.focus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && e.target.id === "wkProjectName") { e.preventDefault(); e.stopPropagation(); wk.naming = null; render(); return; }
  if (state.view !== "wiki" || state.openId != null || !e.target.closest?.(".wk-edit")) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); wkDone(); render(); }
  if (e.key === "Enter" && e.target.id === "wkTitle") { e.preventDefault(); $("#wkText").focus(); }
}, true);
// a phone can drop the app once it is out of sight: save what is typed first
document.addEventListener("visibilitychange", () => { if (document.hidden) wkCommit(); });
