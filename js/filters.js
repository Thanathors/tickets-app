// Search and filters for the Board and the Archive.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ search + filters ============
// Every word must match: "12" or "#12" finds ticket 12 ("12" also finds it in the text), anything else
// is looked up in the title and description, ignoring case.
function matchesFilters(t) {
  if (state.fType !== "all" && t.type !== state.fType) return false;
  if (state.fPrio === "none" ? t.priority != null : state.fPrio !== "any" && t.priority !== +state.fPrio) return false;
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = `${t.title}\n${t.description || ""}`.toLowerCase();
  return words.every((w) => {
    const m = /^(#?)(\d+)$/.exec(w);
    if (m && t.id === +m[2]) return true;
    return !(m && m[1]) && text.includes(w);
  });
}
// filters that apply to the current view (the epic filter is the board's only)
const filterCount = () => (state.q.trim() ? 1 : 0) + (state.fType !== "all") + (state.fPrio !== "any") +
  (state.view === "board" && state.epic !== "all");
function setFilter(k, v) {
  state[k] = v;
  localStorage.setItem({ q: "tickets.q", fType: "tickets.fType", fPrio: "tickets.fPrio", epic: "tickets.epic" }[k], v);
  render();
}
function resetFilters() {
  Object.assign(state, { q: "", fType: "all", fPrio: "any" });
  if (state.view === "board") state.epic = "all";
  ["tickets.q", "tickets.fType", "tickets.fPrio"].forEach((k) => localStorage.removeItem(k));
  localStorage.setItem("tickets.epic", state.epic);
  render();
}
const noMatchHtml = (what) => `<div class="empty lane-empty">No ${what} match the search or filters.
  <button type="button" data-freset>Reset filters</button></div>`;

// the filter bar lives outside #main; this brings it in line with the state after each render
function renderFilters() {
  const show = configured() && !!state.data && (state.view === "board" || state.view === "archive");
  const bar = $("#filters");
  bar.classList.toggle("hidden", !show);
  if (!show) return;
  const q = $("#q");
  if (document.activeElement !== q && q.value !== state.q) q.value = state.q;
  q.placeholder = state.view === "archive" ? "Search the archive…" : "Search tickets…";
  $("#qClear").classList.toggle("hidden", !state.q);
  if ($("#fPrio").options.length < 3) $("#fPrio").insertAdjacentHTML("beforeend", PRIORITIES.map((p) => `<option value="${p}">P${p}</option>`).join(""));
  $("#fType").value = state.fType; $("#fPrio").value = state.fPrio;
  $("#fType").classList.toggle("on", state.fType !== "all");
  $("#fPrio").classList.toggle("on", state.fPrio !== "any");
  const n = (state.fType !== "all") + (state.fPrio !== "any");
  $("#fN").textContent = n; $("#fN").classList.toggle("hidden", !n);
  bar.classList.toggle("open", state.filtersOpen);
  $("#fToggle").setAttribute("aria-expanded", state.filtersOpen);
  const active = filterCount() > 0, c = state.count;
  $("#fCount").textContent = active && c ? `${c.n} of ${c.total} ${state.view === "archive" ? "archived" : "tickets"}` : "";
  $(".fmeta", bar).classList.toggle("hidden", !active);
}
