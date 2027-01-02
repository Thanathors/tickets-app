// Rendering: the render() entry point, the Board, Epics and Archive views.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ rendering ============
function render() {
  // a sync or save mid-drag waits: re-rendering would pull the card out from under the pointer
  if (state.drag) return;
  // keep keyboard focus on the same card
  const focused = document.activeElement?.closest?.("#main .card")?.dataset.id;
  renderMain();
  renderFilters();
  renderBulkBar();
  if (cal.open) renderCalendar();
  if (focused && document.activeElement === document.body) $(`#main .card[data-id="${focused}"]`)?.focus({ preventScroll: true });
}

function renderMain() {
  setSync();
  const section = SECTIONS.includes(state.view) ? state.view : "tickets";
  $("#homeBtn").classList.toggle("on", section === "home");
  document.title = section === "home" ? "David's" : `${SECTION_NAME[section]} · David's`;
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === state.view));
  $("#nav").classList.toggle("hidden", section !== "tickets");
  $("#dlNav").classList.toggle("hidden", section !== "devlog");
  $("#ntNav").classList.toggle("hidden", section !== "notes");
  document.querySelectorAll("#ntNav button").forEach((b) => b.classList.toggle("on", (b.dataset.ntpage === "archive") === nt.archive));
  document.querySelectorAll("#dlNav button").forEach((b) => b.classList.toggle("on", b.dataset.dlpage === dl.page));
  const main = $("#main");
  if (section === "home") { $("#epicFilter").classList.add("hidden"); renderHome(main); if (state.openId != null) renderModal(); return; }
  if (section === "apps") { $("#epicFilter").classList.add("hidden"); renderApps(main); return; }
  if (!configured()) {
    main.innerHTML = `<div class="empty" style="padding:40px 0">Connect your GitHub repo to get started.
      <p><button class="primary" onclick="openSettings()">Open settings</button></p></div>`;
    $("#epicFilter").classList.add("hidden");
    return;
  }
  if (section === "todo") { $("#epicFilter").classList.add("hidden"); renderTodo(main); return; }
  if (section === "notes") { $("#epicFilter").classList.add("hidden"); renderNotes(main); return; }
  if (section === "wiki") { $("#epicFilter").classList.add("hidden"); renderWiki(main); if (state.openId != null) renderModal(); return; }
  if (!tk.data) { main.innerHTML = `<div class="empty">Loading…</div>`; return; }

  // epic filter
  const ef = $("#epicFilter");
  ef.classList.toggle("hidden", state.view !== "board");
  if (state.epic !== "all" && state.epic !== "none" && !epics().some((e) => String(e.id) === state.epic)) state.epic = "all";
  ef.innerHTML = `<option value="all">All tickets</option><option value="none">No epic</option>` +
    epics().map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join("");
  ef.value = state.epic;

  if (state.view === "board") renderBoard(main);
  else if (state.view === "epics") renderEpics(main);
  else if (state.view === "devlog") renderDevlog(main);
  else renderArchive(main);
  if (state.openId != null) renderModal();
}

// epic rows minimized on this device ("none" is the No epic row)
const folded = new Set((localStorage.getItem("tickets.folded") || "").split(",").filter(Boolean));
function setFold(key, on) {
  on ? folded.add(key) : folded.delete(key);
  localStorage.setItem("tickets.folded", [...folded].join(","));
}

function renderBoard(main) {
  const all = tickets().filter((t) => !t.archived && t.type !== "epic");
  const inEpic = all.filter((t) => state.epic === "all" || (state.epic === "none" ? t.epic == null : String(t.epic) === state.epic));
  const visible = inEpic.filter(matchesFilters);
  state.count = { n: visible.length, total: all.length };
  // keep a half-typed ticket (and the focus) when a sync re-renders the board
  const keep = $("#addTitle") ? { title: $("#addTitle").value, prio: $("#addPrio").value, focus: document.activeElement?.id } : null;
  const cols = STATUSES.map(([s, label]) => {
    let items = visible.filter((t) => t.status === s);
    items = s === "resolved" ? items.sort((a, b) => b.updated.localeCompare(a.updated)) : items.sort(byPriority);
    return { s, label, items };
  });
  // one row (lane) per epic that has tickets on the board, then the tickets without an epic
  const lanes = [...epics().map((e) => ({ epic: e.id, title: e.title })), { epic: null, title: "No epic" }]
    .map((l) => ({ ...l, cols: cols.map((c) => c.items.filter((t) => (t.epic ?? null) === l.epic)) }))
    .filter((l) => l.cols.some((items) => items.length));
  const showLanes = state.epic === "all";
  const mi = STATUSES.findIndex(([s]) => s === state.mobileCol);
  const searching = !!state.q.trim();  // a search opens every row, so no match stays out of sight
  const isFolded = (l) => !searching && folded.has(String(l.epic ?? "none"));
  const cell = (c, items, epic, laneHidden, fold) => `
      <section class="col ${state.mobileCol === c.s ? "show" : ""} ${laneHidden ? "mhide" : ""} ${fold ? "folded" : ""}" data-status="${c.s}" data-epic="${epic ?? ""}">
        ${items.map(cardHtml).join("")}</section>`;
  main.innerHTML = `
    <form class="add" id="addForm">
      <select id="addType"><option value="task">Task</option><option value="bug">Bug</option></select>
      <select id="addEpic" title="Epic for the new ticket"><option value="">No epic</option>${epics().map((e) =>
        `<option value="${e.id}">${esc(e.title)}</option>`).join("")}</select>
      <select id="addPrio" title="Priority for the new ticket (1 = highest)">${prioOptions(null, "No prio")}</select>
      <input type="text" id="addTitle" placeholder="Add a ticket…" autocomplete="off" enterkeyhint="done">
      <button class="primary" id="addBtn">Add</button>
    </form>
    <div class="tabs seg">${cols.map((c) => `<button data-col="${c.s}" class="${state.mobileCol === c.s ? "on" : ""}">${c.label} <span class="n">${c.items.length}</span></button>`).join("")}</div>
    <div class="board">${cols.map((c) => `
      <h2 class="colhead" data-s="${c.s}">${c.label} <span class="n">${c.items.length}</span>
        ${c.s === "resolved" && c.items.length ? `<button data-archive-resolved title="Move all resolved tickets to the archive">Archive all</button>` : ""}</h2>`).join("")}
      ${!visible.length ? inEpic.length ? noMatchHtml("tickets") : `<div class="empty lane-empty">Nothing here</div>` : showLanes ? lanes.map((l) => `
      <div class="lane ${l.cols[mi].length || isFolded(l) ? "" : "mhide"}"
        ${l.epic != null ? `data-open="${l.epic}" title="Open epic"` : ""}>${searching ? "" : `<button type="button" class="fold"
        data-fold="${l.epic ?? "none"}" aria-expanded="${!isFolded(l)}" aria-label="${isFolded(l) ? "Expand" : "Minimize"} ${esc(l.title)}">${isFolded(l) ? "▸" : "▾"}</button>`}${esc(l.title)}
        <span class="n">${l.cols.reduce((n, items) => n + items.length, 0)}</span></div>
      ${cols.map((c, i) => cell(c, l.cols[i], l.epic, !l.cols[mi].length, isFolded(l))).join("")}`).join("")
      : cols.map((c) => cell(c, c.items, /^\d+$/.test(state.epic) ? +state.epic : null)).join("")}
    </div>`;

  if (keep) {
    $("#addTitle").value = keep.title; $("#addPrio").value = keep.prio;
    if (/^add(Title|Type|Epic|Prio|Btn)$/.test(keep.focus || "")) $("#" + keep.focus).focus();
  }
  $("#addType").value = localStorage.getItem("tickets.addType") || "task";
  $("#addType").onchange = (e) => localStorage.setItem("tickets.addType", e.target.value);
  // the epic picker follows the board filter, and keeps a manual choice until the filter changes
  const addEpic = $("#addEpic");
  if (state.addEpicFilter !== state.epic) { state.addEpic = null; state.addEpicFilter = state.epic; }
  addEpic.value = state.addEpic ?? (/^\d+$/.test(state.epic) ? state.epic : "");
  if (addEpic.selectedIndex < 0) addEpic.value = "";
  addEpic.onchange = () => { state.addEpic = addEpic.value; };
  $("#addForm").onsubmit = (e) => {
    e.preventDefault();
    const title = $("#addTitle").value.trim(); if (!title) { $("#addTitle").focus(); return; }
    const epic = addEpic.value ? +addEpic.value : null;
    const status = innerWidth <= 720 ? state.mobileCol : "todo";
    const priority = $("#addPrio").value ? +$("#addPrio").value : null;
    $("#addTitle").value = ""; $("#addPrio").value = "";
    setFold(String(epic ?? "none"), false);  // the new card must be seen
    createTicket({ type: $("#addType").value, title, epic, status, priority });
    $("#addTitle").focus();
  };
  main.querySelectorAll("[data-fold]").forEach((b) => b.onclick = () => {
    const key = b.dataset.fold, on = !folded.has(key);
    setFold(key, on);
    // a minimized card can't stay selected: a bulk change would hit it unseen
    if (on) for (const id of state.sel) if (String(byId(id)?.epic ?? "none") === key) state.sel.delete(id);
    render();
    $(`#main [data-fold="${key}"]`)?.focus({ preventScroll: true });
  });
  main.querySelectorAll(".tabs button").forEach((b) => b.onclick = () => { state.mobileCol = b.dataset.col; render(); });
  main.querySelector("[data-archive-resolved]")?.addEventListener("click", () => {
    const ids = cols[2].items.map((t) => t.id);
    op({ kind: "archive", ids, value: true }, `Archive ${ids.length} resolved`);
  });
}

function cardHtml(t) {
  // the epic is shown by the lane (or the filter)
  const p = t.priority;
  const meta = `#${t.id}` + (p ? ` <span class="prio ${p <= 3 ? "high" : p <= 6 ? "mid" : ""}" title="Priority ${p} (1 = highest)">P${p}</span>` : "");
  return `<div class="card ${t.status}${selCls(t.id)}" data-id="${t.id}" data-open="${t.id}" ${selAttrs(t.id)} tabindex="0">
    ${checkHtml}${mark(t.type)}<div class="t"><div>${esc(t.title)}</div><div class="meta">${meta}</div></div></div>`;
}

function renderEpics(main) {
  const list = epics();
  main.innerHTML = `
    <form class="add" id="addEpic"><input type="text" id="epicTitle" placeholder="New epic…" autocomplete="off" enterkeyhint="done"></form>
    <div class="list">${list.map((e) => {
      const kids = childrenOf(e.id), done = kids.filter((k) => k.status === "resolved").length;
      return `<div class="row${selCls(e.id)}" data-goto="${e.id}" ${selAttrs(e.id)}>${checkHtml}${mark("epic")}
        <div class="t"><div>${esc(e.title)}</div><div class="sub">#${e.id} · ${done}/${kids.length} resolved</div></div>
        <span class="pill" data-s="${e.status}">${STATUS_LABEL[e.status]}</span>
        <div class="bar"><div style="width:${kids.length ? (100 * done) / kids.length : 0}%"></div></div>
        <button data-open="${e.id}" title="Edit epic">Edit</button></div>`;
    }).join("") || `<div class="empty">No epics yet. Epics group tasks and bugs.</div>`}</div>`;
  $("#addEpic").onsubmit = (ev) => {
    ev.preventDefault();
    const title = $("#epicTitle").value.trim(); if (!title) return;
    createTicket({ type: "epic", title });
  };
  main.querySelectorAll("[data-goto]").forEach((r) => r.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-open]")) return;
    state.epic = r.dataset.goto; localStorage.setItem("tickets.epic", state.epic);
    setView("board");
  }));
}

function renderArchive(main) {
  const all = tickets().filter((t) => t.archived);
  const list = all.filter(matchesFilters).sort((a, b) => b.updated.localeCompare(a.updated));
  state.count = { n: list.length, total: all.length };
  main.innerHTML = `<div class="list">${list.map((t) => {
    const e = t.epic != null ? byId(t.epic) : null;
    return `<div class="row${selCls(t.id)}" data-open="${t.id}" ${selAttrs(t.id)}>${checkHtml}${mark(t.type)}
      <div class="t"><div>${esc(t.title)}</div><div class="sub">#${t.id} · ${STATUS_LABEL[t.status]}${e ? " · " + esc(e.title) : ""}</div></div>
      <button data-restore="${t.id}">Restore</button>
      <button class="danger" data-delete="${t.id}">Delete</button></div>`;
  }).join("") || (all.length ? noMatchHtml("archived tickets")
    : `<div class="empty">The archive is empty. Archived tickets end up here, where you can restore or delete them.</div>`)}</div>`;
  main.querySelectorAll("[data-restore]").forEach((b) => b.onclick = (ev) => {
    ev.stopPropagation(); const id = +b.dataset.restore;
    op({ kind: "archive", ids: [id], value: false }, `Restore #${id}`);
  });
  main.querySelectorAll("[data-delete]").forEach((b) => b.onclick = (ev) => {
    ev.stopPropagation(); const id = +b.dataset.delete;
    if (confirm(`Delete #${id} "${byId(id)?.title}" for good?`)) op({ kind: "delete", ids: [id] }, `Delete #${id}`);
  });
}
