// Apps section.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ apps ============
// Small standalone pages kept in the private data repo, like the tickets: apps/apps.json lists them,
// each is an .html in apps/. They load with the token and show in a frame. To add or edit one: vault.py get / put
// in the data repo (the files are encrypted), and list it in apps/apps.json. "fill": true gives it the whole screen on a
// phone (the page then gets data-fill on <html> and lays itself out to the frame's height).
// "cat" puts it in a section of the Apps page (APP_CATS); one without goes under Other.
const APP_CATS = [["game", "Games"], ["helper", "Helpers"], ["utility", "Utilities"]];
async function fetchText(path) {
  return (await fetchFile(path))?.text ?? null;
}
const appsDir = () => cfg.path.replace(/[^/]*$/, "apps/");
// Zen Garden was removed: clear what it saved on this device.
for (const k of ["zen.garden", "zen.garden.rake", "zen.garden.sound"]) localStorage.removeItem(k);
if (localStorage.getItem("apps.open") === "zen-garden") localStorage.removeItem("apps.open");
const apps = { open: localStorage.getItem("apps.open"), list: JSON.parse(localStorage.getItem("apps.list") || "null"),
  html: {}, loading: false, error: null };
const appTheme = () => {
  const t = document.documentElement.dataset.theme;
  return t === "dark" || t === "light" ? t : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};
async function appsRefresh() {
  if (!configured() || apps.loading) return;
  apps.loading = true;
  try {
    const text = await fetchText(appsDir() + "apps.json");
    const list = text ? JSON.parse(text).apps || [] : [];
    const changed = JSON.stringify(list) !== JSON.stringify(apps.list);
    apps.list = list; apps.error = null;
    localStorage.setItem("apps.list", JSON.stringify(list));
    if (changed && state.view === "apps" && !$(".app-frame")) render();
  } catch (e) { apps.error = e.message; if (state.view === "apps" && !apps.list) render(); }
  finally { apps.loading = false; }
}
// The page's html, from this device's cache or the repo (then cached for offline use).
async function appHtml(app) {
  const key = "apps.page." + app.id;
  const cached = localStorage.getItem(key);
  const fresh = fetchText(cfg.path.replace(/[^/]*$/, "") + app.file).then((t) => {
    if (t != null) { try { localStorage.setItem(key, t); } catch {} }
    return t;
  });
  if (cached != null) { fresh.catch(() => {}); return cached; }
  const t = await fresh;
  if (t == null) throw new Error(`${app.file} isn't in the repo`);
  return t;
}
// one titled grid per category that has apps
function appSections() {
  const known = APP_CATS.map(([id]) => id);
  return [...APP_CATS, ["", "Other"]].map(([id, label]) => {
    const list = apps.list.filter((a) => (known.includes(a.cat) ? a.cat : "") === id);
    return list.length ? `<h3 class="apps-cat">${label}</h3><div class="apps-grid">${list.map((a) => `<button class="app-card" data-app="${esc(a.id)}"><b>${esc(a.name)}</b>
      <span class="muted">${esc(a.desc || "")}</span></button>`).join("")}</div>` : "";
  }).join("");
}
function renderApps(main) {
  if (!configured()) {
    main.innerHTML = `<div class="empty" style="padding:40px 0">Connect your GitHub repo to get started.
      <p><button class="primary" onclick="openSettings()">Open settings</button></p></div>`;
    return;
  }
  if (!apps.list) { main.innerHTML = `<div class="empty">${apps.error ? esc(apps.error) : "Loading apps…"}</div>`; appsRefresh(); return; }
  const app = apps.list.find((a) => a.id === apps.open);
  // render() also runs on every sync; keep the running app (and its game) instead of reloading it.
  if (app && main.querySelector(`.app-frame[data-app-id="${CSS.escape(app.id)}"]`)) return;
  if (!app) {
    main.innerHTML = `<div class="dl-head"><div><div class="dl-eyebrow">Small things</div><h2>Apps</h2></div></div>
      ${appSections() || `<div class="empty">No apps yet.</div>`}`;
    return;
  }
  const fill = !!app.fill && matchMedia("(max-width: 700px), (pointer: coarse) and (max-height: 500px)").matches;
  main.innerHTML = `${fill ? `<div class="app-full">` : ""}<div class="dl-head"><div><div class="dl-eyebrow"><button data-app="">← Apps</button></div>
      <h2>${esc(app.name)}</h2></div></div>
    <div class="empty" id="appStatus">Loading…</div>${fill ? `</div>` : ""}`;
  appHtml(app).then((html) => {
    if (apps.open !== app.id || state.view !== "apps") return;
    const f = document.createElement("iframe");
    f.className = "app-frame"; f.dataset.appId = app.id; f.title = app.name;
    // the app reads ?theme= from its URL when served as a file; here it gets the theme on <html> instead
    f.srcdoc = html.replace(/<html\b/i, `<html data-theme="${appTheme()}"${fill ? " data-fill" : ""}`);
    $("#appStatus")?.replaceWith(f);
  }).catch((e) => { const s = $("#appStatus"); if (s) s.textContent = e.message; });
}
function openApp(id) { apps.open = id || null; id ? localStorage.setItem("apps.open", id) : localStorage.removeItem("apps.open"); render(); }
document.addEventListener("click", (e) => { const a = e.target.closest("[data-app]"); if (a) openApp(a.dataset.app); });
addEventListener("message", (e) => {
  const f = $(".app-frame");
  if (f && !f.closest(".app-full") && e.source === f.contentWindow && e.data?.appHeight) f.style.height = e.data.appHeight + "px";
});
