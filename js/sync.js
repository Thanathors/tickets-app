// Ticket ops (create/update/archive/delete), the save queue that syncs tickets.json, and small helpers.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ operations ============
// Changes are recorded as replayable ops, so if another device saved first we
// re-apply them on top of its version. `map` remaps ids of tickets created in this batch.
function apply(data, op, map) {
  const id = (x) => (x != null && map[x] != null ? map[x] : x);
  const find = (x) => data.tickets.find((t) => t.id === id(x));
  switch (op.kind) {
    case "create": {
      // already there? (a save went through but its reply was lost) - don't add it twice
      const same = data.tickets.find((k) => k.created === op.ticket.created && k.title === op.ticket.title && k.type === op.ticket.type);
      if (same) { map[op.ticket.id] = same.id; break; }
      const t = { ...op.ticket, id: data.nextId++, epic: id(op.ticket.epic) ?? null };
      map[op.ticket.id] = t.id;
      data.tickets.push(t);
      break;
    }
    case "update": {
      const t = find(op.id); if (!t) break;
      const patch = { ...op.patch };
      if ("epic" in patch) patch.epic = id(patch.epic) ?? null;
      if (patch.type && patch.type !== "epic" && t.type === "epic")
        data.tickets.forEach((k) => { if (k.epic === t.id) k.epic = null; });
      if (patch.type === "epic") patch.epic = null;
      if (patch.status && patch.status !== t.status) patch.statusChanged = op.at;
      Object.assign(t, patch, { updated: op.at });
      break;
    }
    case "archive": {
      for (const x of op.ids) {
        const t = find(x); if (!t) continue;
        const group = [t, ...(t.type === "epic" ? data.tickets.filter((k) => k.epic === t.id) : [])];
        group.forEach((k) => { if (!!k.archived !== op.value) { k.archived = op.value; k.updated = op.at; } });
      }
      break;
    }
    case "delete": {
      const gone = new Set();
      for (const x of op.ids) {
        const t = find(x); if (!t) continue;
        gone.add(t.id);
        if (t.type === "epic") data.tickets.forEach((k) => {
          if (k.epic === t.id) { if (k.archived) gone.add(k.id); else k.epic = null; }
        });
      }
      data.tickets = data.tickets.filter((t) => !gone.has(t.id));
      break;
    }
  }
}

// ============ sync engine ============
const state = {
  data: JSON.parse(localStorage.getItem("tickets.cache") || "null"),
  sha: localStorage.getItem("tickets.sha"),
  pending: [], flushing: false, error: null,
  view: localStorage.getItem("tickets.view") || "board", ticketView: localStorage.getItem("tickets.ticketView") || "board",
  epic: localStorage.getItem("tickets.epic") || "all", mobileCol: "todo",
  openId: null, drag: null,
  // search + filters on the board and archive (kept on this device, like the epic filter)
  q: localStorage.getItem("tickets.q") || "", fType: localStorage.getItem("tickets.fType") || "all",
  fPrio: localStorage.getItem("tickets.fPrio") || "any", filtersOpen: false, count: null,
  // select mode: the ids picked for a bulk change
  selecting: false, sel: new Set(),
};
if (!["all", "task", "bug"].includes(state.fType)) state.fType = "all";
if (!["any", "none", ...PRIORITIES.map(String)].includes(state.fPrio)) state.fPrio = "any";

function cache() {
  localStorage.setItem("tickets.cache", JSON.stringify(state.data));
  if (state.sha) localStorage.setItem("tickets.sha", state.sha);
}

function setSync() {
  const el = $("#sync");
  const busy = state.flushing || state.pending.length || td.flushing || td.pending.length;
  const error = state.error || td.error;
  el.className = "sync" + (error ? " error" : busy ? " busy" : "");
  $("span", el).textContent = error ? error : busy ? "Saving…" : "Synced";
}

function op(o, message) { runOps([{ op: o, message }]); }
// Several ops saved together (one commit), and undone together: `label` names the step in the undo toast.
function runOps(list, label = list[0]?.message, undoable = true) {
  if (!list.length) return;
  const before = undoable ? snapshot() : null;
  for (const p of list) { p.op.at = now(); apply(state.data, p.op, {}); state.pending.push(p); }
  if (before) recordUndo(label, before);
  cache(); render(); flush();
}

async function flush() {
  if (state.flushing || !state.pending.length) return;
  state.flushing = true; setSync();
  try {
    while (state.pending.length) {
      const batch = state.pending.length;
      const message = state.pending.map((p) => p.message).filter(Boolean).join("; ");
      try {
        state.sha = await pushRemote(serialize(state.data), state.sha, message);
        state.pending.splice(0, batch);
        state.error = null;
      } catch (e) {
        if (!e.conflict) throw e;
        // someone else saved first: take theirs and replay ours on top
        const remote = await fetchRemote();
        const map = {};
        state.pending.forEach((p) => apply(remote.data, p.op, map));
        if (state.openId != null && map[state.openId] != null) state.openId = map[state.openId];
        remapUndo(map);
        state.data = remote.data; state.sha = remote.sha;
        render();
      }
      cache();
    }
  } catch (e) {
    state.error = navigator.onLine ? e.message : "Offline — will retry";
    setTimeout(flush, 5000);
  } finally {
    state.flushing = false; setSync();
  }
}

async function refresh() {
  if (state.view === "devlog") dlRefresh();
  if (state.view === "todo") tdRefresh();
  if (!configured() || state.flushing || state.pending.length) return;
  try {
    const remote = await fetchRemote();
    state.error = null;
    if (remote.sha !== state.sha || !state.data) {
      state.data = remote.data; state.sha = remote.sha; cache(); render();
    }
  } catch (e) { state.error = navigator.onLine ? e.message : "Offline"; }
  setSync();
}

// ============ helpers ============
const tickets = () => state.data?.tickets ?? [];
const byId = (id) => tickets().find((t) => t.id === id);
const epics = (archived = false) => tickets().filter((t) => t.type === "epic" && !!t.archived === archived);
const childrenOf = (eid) => tickets().filter((t) => t.epic === eid && !t.archived);
const mark = (type) => `<span class="mark ${type}" title="${type}"></span>`;

function createTicket(fields) {
  const t = { id: state.data.nextId, type: "task", title: "", status: "todo", epic: null, priority: null,
    description: "", created: now(), updated: now(), statusChanged: now(), archived: false, ...fields };
  op({ kind: "create", ticket: t }, `Add ${t.type}: ${t.title}`);
  return state.data.nextId - 1;
}
const update = (id, patch, what) => op({ kind: "update", id, patch }, `#${id} ${what}`);
