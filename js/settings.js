// The settings dialog.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ settings ============
// One paste sets up a device: the code holds the repository, the token and the data key.
const CODE = "davids:";
const connectionCode = () => CODE + b64encode(JSON.stringify({ owner: cfg.owner, repo: cfg.repo, token: cfg.token, key: cfg.key || "" }));
function readCode(code) {
  try {
    const c = JSON.parse(b64decode(code.trim().slice(CODE.length)));
    if (code.trim().startsWith(CODE) && c.owner && c.repo && c.token) return c;
  } catch {}
  return null;
}
function openSettings() {
  $("#modalRoot").innerHTML = `
    <div class="scrim" id="scrim"><div class="modal">
      <div style="display:flex;align-items:center"><b>Settings</b><div class="spacer"></div><button id="closeBtn">✕</button></div>
      <p class="muted">Saved on this device only. Tickets live in <code>${esc(cfg.path)}</code> in your private GitHub repo.</p>
      <label class="f">Connection code <span class="muted">(from a connected device: fills in the rest)</span></label>
      <input class="full" type="password" id="sCode" autocomplete="off">
      <label class="f">GitHub username</label><input class="full" type="text" id="sOwner" value="${esc(cfg.owner || "")}" autocapitalize="off" autocorrect="off">
      <label class="f">Data repository</label><input class="full" type="text" id="sRepo" value="${esc(cfg.repo || "davids-data")}" autocapitalize="off" autocorrect="off">
      <label class="f">Personal access token <span class="muted">(fine-grained, this repo only, Contents: read &amp; write)</span></label>
      <input class="full" type="password" id="sToken" value="${esc(cfg.token || "")}" autocomplete="off">
      <label class="f">Data key <span class="muted">(when the data is encrypted)</span></label>
      <input class="full" type="password" id="sKey" value="${esc(cfg.key || "")}" autocomplete="off">
      ${configured() ? `<p><button id="sCopy" title="Holds the token and the data key: treat it like a password">Copy connection code</button></p>` : ""}
      <details style="margin-top:10px"><summary class="muted">Advanced</summary>
        <label class="f">Branch</label><input class="full" type="text" id="sBranch" value="${esc(cfg.branch)}">
        <label class="f">API URL</label><input class="full" type="text" id="sApi" value="${esc(cfg.api)}">
      </details>
      ${window.APP_BUILD ? `<p class="muted">App build ${window.APP_BUILD}${updateNote ? ", " + esc(updateNote) : ""}</p>` : ""}
      <div class="err" id="sErr"></div>
      <footer><button class="danger" id="sForget" title="Remove the token, the data key and everything cached from this device">Sign out</button>
        <div class="spacer"></div><button class="primary" id="sSave">Save &amp; connect</button></footer>
    </div></div>`;
  const close = () => { $("#modalRoot").innerHTML = ""; };
  $("#closeBtn").onclick = close;
  $("#scrim").onclick = (e) => { if (e.target.id === "scrim") close(); };
  $("#sForget").onclick = () => {
    if (!confirm("Remove the token, the data key and everything cached from this device?")) return;
    Object.keys(localStorage).filter((k) => /^(tickets|todo|notes|devlog|wiki|apps)\./.test(k))
      .forEach((k) => localStorage.removeItem(k));
    location.reload();
  };
  $("#sCode").oninput = () => {
    const c = readCode($("#sCode").value);
    $("#sErr").textContent = c || !$("#sCode").value.trim() ? "" : "That isn't a complete connection code";
    if (c) { $("#sOwner").value = c.owner; $("#sRepo").value = c.repo; $("#sToken").value = c.token; $("#sKey").value = c.key || ""; }
  };
  if ($("#sCopy")) $("#sCopy").onclick = async () => {
    try { await navigator.clipboard.writeText(connectionCode()); $("#sCopy").textContent = "Copied"; }
    catch { $("#sErr").textContent = "Couldn't copy the code on this device"; }
  };
  $("#sSave").onclick = async () => {
    const key = $("#sKey").value.trim(), before = { owner: "", repo: "", token: "", key: "", ...cfg };
    if (key && !validKey(key)) { $("#sErr").textContent = "The data key should be 43 characters"; return; }
    Object.assign(cfg, { owner: $("#sOwner").value.trim(), repo: $("#sRepo").value.trim(), token: $("#sToken").value.trim(), key,
      branch: $("#sBranch").value.trim() || "main", api: $("#sApi").value.trim().replace(/\/$/, "") || "https://api.github.com" });
    $("#sErr").textContent = "Connecting…";
    try {
      const remote = await fetchRemote();
      saveCfg();
      shareWithWidget();
      // changes still waiting are saved on top of what GitHub has, instead of being replaced by it
      if (tk.pending.length) tk.flush(); else tk.set(remote);
      close(); render();
    } catch (e) { Object.assign(cfg, before); $("#sErr").textContent = e.message; }  // keep using what worked
  };
}
