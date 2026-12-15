// Home: the dashboard that leads to every section. More widgets go here later.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ home (dashboard) ============
const svg = (body) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  home: svg(`<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>`),
  todo: svg(`<rect x="3" y="4" width="5" height="5" rx="1"/><path d="M4.5 6.5l1 1 2-2"/><path d="M11 6.5h10"/>
    <rect x="3" y="14" width="5" height="5" rx="1"/><path d="M11 16.5h10"/>`),
  tickets: svg(`<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="6" rx="1"/>`),
  notes: svg(`<path d="M5 3h14v11l-7 7H5z"/><path d="M12 21v-7h7"/><path d="M8 8h8M8 12h4"/>`),
  devlog: svg(`<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M10 13.5l4 2-4 2z"/>`),
  apps: svg(`<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
    <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>`),
};
const SECTION_NAME = { home: "David's", todo: "To Do", tickets: "Tickets", notes: "Notes", devlog: "Devlog", apps: "Apps" };

// what each tile says under its name, from what this device already has
function homeStat(s) {
  if (s === "todo") {
    if (!td.data) return "";
    const left = td.data.items.filter((x) => !x.done).length;
    return left ? `${left} left to do` : "All done";
  }
  if (s === "tickets") {
    if (!tk.data) return "";
    const open = tickets().filter((t) => !t.archived && t.type !== "epic");
    const n = (st) => open.filter((t) => t.status === st).length;
    return `<span class="nw">${n("in-progress")} in progress</span> · <span class="nw">${n("todo")} to do</span>`;
  }
  if (s === "notes") {
    if (!nt.data) return "";
    const live = nt.data.notes.filter((n) => !n.archived), pinned = live.filter((n) => n.pinned).length;
    return live.length ? `<span class="nw">${plural(live.length, "note")}</span>` + (pinned ? ` · <span class="nw">${pinned} pinned</span>` : "") : "No notes yet";
  }
  if (s === "devlog") {
    const days = dl.data?.days || [];
    return days.length ? `Day ${Math.max(...days.map((d) => d.day || 0))} · ${esc(days.at(-1).title || "")}` : "";
  }
  if (s === "apps") return apps.list ? plural(apps.list.length, "app") : "";
  return "";
}

function renderHome(main) {
  const tiles = ["todo", "tickets", "notes", "devlog", "apps"];
  main.innerHTML = `<div class="home">
    <div class="home-tiles">${tiles.map((s) => `
      <button class="home-tile" data-go="${s}" data-s="${s}">
        <span class="ic">${ICONS[s]}</span>
        <span class="tx"><b>${SECTION_NAME[s]}</b><span class="muted">${homeStat(s) || "&nbsp;"}</span></span>
      </button>`).join("")}</div>
  </div>`;
}

// open a section the way its old tab did: Tickets goes back to the last board/epics/archive view
function goSection(s) {
  if (s === "apps") { apps.open = null; appsRefresh(); }
  if (s === "todo") td.refresh();
  if (s === "devlog") dlRefresh();
  if (s === "notes") nt.refresh();
  if (s === "home") { td.refresh(); nt.refresh(); dlRefresh(); appsRefresh(); }
  setView(s === "tickets" ? state.ticketView : s);
}
document.addEventListener("click", (e) => { const g = e.target.closest("[data-go]"); if (g) goSection(g.dataset.go); });
