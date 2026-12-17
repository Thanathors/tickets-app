// A JSON file in the data repo, kept in sync: the shared engine behind Tickets and To Do.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ synced file ============
// Changes are replayable ops: each is applied to the local copy at once (so the app works offline),
// queued, and saved as one commit with the others waiting. If another device saved first, its version
// is fetched and the waiting ops are applied again on top of it. The local copy and its sha live in
// localStorage under "<name>.cache" / "<name>.sha".
//
//   apply(data, op, map)  does one op. `map` is shared by one replay, for ops that need to pass
//                         something along (tickets: the ids that new tickets got in the other version).
//   normal(data)          fills in what an older (or missing) file lacks.
//   onReplay(map)         after a replay, before the new version shows.
//   onChange()            a newer version came in (refresh).   onError()  a refresh failed.
const syncedFiles = [];
function syncedFile({ name, path, apply, normal = (d) => d, onReplay, onChange = () => render(), onError }) {
  const cached = JSON.parse(localStorage.getItem(name + ".cache") || "null");
  const f = {
    name, data: cached && normal(cached), sha: localStorage.getItem(name + ".sha"),
    pending: JSON.parse(localStorage.getItem(name + ".pending") || "[]"), flushing: false, error: null,
    get busy() { return f.flushing || f.pending.length > 0; },
    cache() {
      // the changes still waiting to be saved are kept too, so closing the tab (or the phone killing the app) before they
      // reach GitHub doesn't lose them: they are sent the next time the app opens
      if (f.pending.length) localStorage.setItem(name + ".pending", JSON.stringify(f.pending)); else localStorage.removeItem(name + ".pending");
      localStorage.setItem(name + ".cache", JSON.stringify(f.data));
      if (f.sha) localStorage.setItem(name + ".sha", f.sha);
    },
    // take a version fetched from GitHub as the local copy
    set(remote) { f.data = normal(remote.data); f.sha = remote.sha; f.error = null; f.cache(); },
    // apply an op now and queue it; several add()s then one save() make one commit
    add(op, message) { op.at = now(); apply(f.data, op, {}); f.pending.push({ op, message }); },
    save() { f.cache(); render(); f.flush(); },
    change(op, message) { f.add(op, message); f.save(); },

    async flush() {
      if (f.flushing || !f.pending.length) return;
      f.flushing = true; setSync();
      try {
        while (f.pending.length) {
          const batch = f.pending.length;
          const message = f.pending.map((p) => p.message).filter(Boolean).join("; ");
          try {
            f.sha = await pushRemote(serialize(f.data), f.sha, message, path());
            f.pending.splice(0, batch);
            f.error = null;
          } catch (e) {
            if (!e.conflict) throw e;
            // someone else saved first: take theirs and replay ours on top
            const remote = await fetchRemote(path());
            const data = normal(remote.data), map = {};
            f.pending.forEach((p) => apply(data, p.op, map));
            onReplay?.(map);
            f.data = data; f.sha = remote.sha;
            render();
          }
          f.cache();
        }
      } catch (e) {
        f.error = navigator.onLine ? e.message : "Offline — will retry";
        setTimeout(f.flush, 5000);
      } finally {
        f.flushing = false; setSync();
      }
    },

    async refresh() {
      if (!configured() || f.busy) return;
      try {
        const remote = await fetchRemote(path());
        // a change made while this was loading is newer: keep it (it saves on top of `remote` anyway)
        if (f.busy) return;
        f.error = null;
        if (remote.sha !== f.sha || !f.data) { f.set(remote); onChange(); }
      } catch (e) { f.error = navigator.onLine ? e.message : "Offline"; onError?.(); }
      setSync();
    },
  };
  syncedFiles.push(f);
  if (f.pending.length) setTimeout(() => { if (configured()) f.flush(); }, 0); // left over from last time
  return f;
}

// the dot in the header: saving, an error, or all synced (over every synced file)
function setSync() {
  const el = $("#sync");
  const busy = syncedFiles.some((f) => f.busy), error = syncedFiles.map((f) => f.error).find(Boolean);
  el.className = "sync" + (error ? " error" : busy ? " busy" : "");
  $("span", el).textContent = error ? error : busy ? "Saving…" : "Synced";
}
