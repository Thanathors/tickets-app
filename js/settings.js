// The settings dialog.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ settings ============
function openSettings() {
  $("#modalRoot").innerHTML = `
    <div class="scrim" id="scrim"><div class="modal">
      <div style="display:flex;align-items:center"><b>Settings</b><div class="spacer"></div><button id="closeBtn">✕</button></div>
      <p class="muted">Saved on this device only. Tickets live in <code>${esc(cfg.path)}</code> in your private GitHub repo.</p>
      <label class="f">GitHub username</label><input class="full" type="text" id="sOwner" value="${esc(cfg.owner || "")}" autocapitalize="off" autocorrect="off">
      <label class="f">Data repository</label><input class="full" type="text" id="sRepo" value="${esc(cfg.repo || "tickets")}" autocapitalize="off" autocorrect="off">
      <label class="f">Personal access token <span class="muted">(fine-grained, this repo only, Contents: read &amp; write)</span></label>
      <input class="full" type="password" id="sToken" value="${esc(cfg.token || "")}" autocomplete="off">
      <details style="margin-top:10px"><summary class="muted">Advanced</summary>
        <label class="f">Branch</label><input class="full" type="text" id="sBranch" value="${esc(cfg.branch)}">
        <label class="f">API URL</label><input class="full" type="text" id="sApi" value="${esc(cfg.api)}">
      </details>
      <div class="err" id="sErr"></div>
      <footer><button class="danger" id="sForget" title="Remove the token and cached tickets, to-dos, devlog and apps from this device">Sign out</button>
        <div class="spacer"></div><button class="primary" id="sSave">Save &amp; connect</button></footer>
    </div></div>`;
  const close = () => { $("#modalRoot").innerHTML = ""; };
  $("#closeBtn").onclick = close;
  $("#scrim").onclick = (e) => { if (e.target.id === "scrim") close(); };
  $("#sForget").onclick = () => {
    if (!confirm("Remove the token and cached tickets, to-dos, devlog and apps from this device?")) return;
    Object.keys(localStorage).filter((k) => /^(tickets|todo|devlog|apps)\./.test(k))
      .forEach((k) => localStorage.removeItem(k));
    location.reload();
  };
  $("#sSave").onclick = async () => {
    Object.assign(cfg, { owner: $("#sOwner").value.trim(), repo: $("#sRepo").value.trim(), token: $("#sToken").value.trim(),
      branch: $("#sBranch").value.trim() || "main", api: $("#sApi").value.trim().replace(/\/$/, "") || "https://api.github.com" });
    $("#sErr").textContent = "Connecting…";
    try {
      const remote = await fetchRemote();
      saveCfg();
      state.data = remote.data; state.sha = remote.sha; state.error = null; cache();
      close(); render();
    } catch (e) { $("#sErr").textContent = e.message; }
  };
}
