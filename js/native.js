// What only the Android app does: back button, widget links, the widget's settings, self-updates. Does nothing in a browser.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ Android app ============
const isApp = !!window.Capacitor?.isNativePlatform?.();
const RELEASE = "https://github.com/Thanathors/davids/releases/download/latest/";

// hand the GitHub settings to the home screen widget (an empty token clears it)
function shareWithWidget() {
  if (!isApp) return;
  Capacitor.Plugins.WidgetBridge.set({ owner: cfg.owner || "", repo: cfg.repo || "", branch: cfg.branch, token: cfg.token || "", key: cfg.key || "" });
}

// the phone's back button: close what is on top, then go Home, then leave the app
function goBack() {
  if (nt.open) return ntClose();
  if ($("#modalRoot").innerHTML) return state.openId != null ? closeModal() : ($("#modalRoot").innerHTML = "");
  if (cal.open) return closeCalendar();
  if (state.selecting) return stopSelect();
  if (state.view === "wiki" && wkBack()) return;
  const app = state.view === "apps" && apps.list?.find((a) => a.id === apps.open);
  if (app) return openApp(null);
  if (state.view !== "home") return goSection("home");
  Capacitor.Plugins.App.minimizeApp();
}

// widget buttons open app.davids://open?go=<section>
function openLink(url) {
  const go = url && new URL(url).searchParams.get("go");
  if (["home", "todo", "notes", "whiteboard", "tickets", "devlog", "wiki", "apps"].includes(go)) goSection(go);
}

// Newer app files are downloaded in the background and used at the next launch.
// A change under android/ can't arrive that way: offer the new APK instead.
let updating = false, offeredApk = false;
let updateNote = "";  // what the last check did, shown in Settings
async function checkForUpdate() {
  if (updating) return;
  updating = true;
  try {
    const { App, CapacitorHttp, CapacitorUpdater } = Capacitor.Plugins;
    const r = await CapacitorHttp.get({ url: RELEASE + "version.json", headers: { "Cache-Control": "no-cache" } });
    if (r.status !== 200) { updateNote = `update check failed (${r.status})`; return; }
    const latest = typeof r.data === "string" ? JSON.parse(r.data) : r.data;
    const installed = Number((await App.getInfo()).build);
    if (latest.nativeVersion > installed) {
      if (!offeredApk) { offeredApk = true; if (confirm("A new version of the app is ready. Download it now?")) location.href = RELEASE + "davids.apk"; }
      return;
    }
    if (latest.build <= window.APP_BUILD) { updateNote = "up to date"; return; }
    const version = String(latest.build);
    const { bundles } = await CapacitorUpdater.list();
    const bundle = bundles.find((b) => b.version === version && b.status !== "error")
      || await CapacitorUpdater.download({ url: RELEASE + latest.bundle, version, checksum: latest.checksum });
    await CapacitorUpdater.next({ id: bundle.id });
    updateNote = `build ${version} is downloaded: restart the app`;
  } catch (e) { updateNote = "update failed: " + e.message; }
  finally { updating = false; }
}

if (isApp) {
  const { App, CapacitorUpdater } = Capacitor.Plugins;
  CapacitorUpdater.notifyAppReady();  // without this the updater takes the new files for broken and rolls back
  shareWithWidget();
  App.addListener("backButton", goBack);
  App.addListener("appUrlOpen", (e) => openLink(e.url));
  App.getLaunchUrl().then((r) => openLink(r?.url));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkForUpdate(); });
  checkForUpdate();
}
