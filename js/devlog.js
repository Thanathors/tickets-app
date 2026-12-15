// Devlog section (devlog.json: days and budget).
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ devlog (BestProjectEver) ============
// devlog.json next to tickets.json, also written by ~/.claude/skills/Day/day.py:
// { version: 1, days: [{ day, date: "YYYY-MM-DD", title, summary: [..], youtube, tickets: [{ id, title }] }],
//   budget: [{ id, date: "YYYY-MM-DD", item, amount, currency: "CAD", note }] }   (budget = what the project has cost so far)
const devlogPath = () => cfg.path.replace(/[^/]*$/, "devlog.json");
// older caches (and devlog.json files) have no budget list yet
const dlNormal = (data) => { const d = data && Array.isArray(data.days) ? data : { version: 1, days: [] };
  if (!Array.isArray(d.budget)) d.budget = []; return d; };
const dlCached = JSON.parse(localStorage.getItem("devlog.cache") || "null");
const dl = { data: dlCached && dlNormal(dlCached), sha: localStorage.getItem("devlog.sha"),
  error: null, editing: null, playing: null, saving: false, bEditing: null,
  page: localStorage.getItem("devlog.page") === "budget" ? "budget" : "days" };
const dlCache = () => { localStorage.setItem("devlog.cache", JSON.stringify(dl.data)); if (dl.sha) localStorage.setItem("devlog.sha", dl.sha); };

async function dlRefresh() {
  if (!configured() || dl.saving) return;
  try {
    const r = await fetchRemote(devlogPath());
    dl.error = null;
    if (r.sha !== dl.sha || !dl.data) {
      dl.data = dlNormal(r.data); dl.sha = r.sha; dlCache();
      if (state.view === "devlog" || state.view === "home") render();
    }
  } catch (e) { dl.error = e.message; if (state.view === "devlog" && !dl.data) render(); }
}

// Apply fn to the latest devlog.json and push it (re-reads and retries if another device saved first).
async function dlChange(message, fn) {
  dl.saving = true;
  try {
    for (let i = 0; i < 3; i++) {
      const r = await fetchRemote(devlogPath());
      const data = dlNormal(r.data);
      fn(data);
      try {
        dl.sha = await pushRemote(serialize(data), r.sha, message, devlogPath());
        dl.data = data; dlCache(); return;
      } catch (e) { if (!e.conflict) throw e; }
    }
    throw new Error("Couldn't save: the devlog kept changing. Try again.");
  } finally { dl.saving = false; }
}
const dlSave = (dayNum, patch) => dlChange(`Devlog: day ${dayNum}`, (data) => {
  const d = data.days.find((x) => x.day === dayNum);
  if (!d) throw new Error(`Day ${dayNum} no longer exists`);
  Object.assign(d, patch);
});
const money = (n, cur = "CAD") => { try { return new Intl.NumberFormat("en-CA", { style: "currency", currency: cur }).format(n); }
  catch { return `${(+n).toFixed(2)} ${cur}`; } };
const todayIso = () => { const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function ytId(url) {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return u.pathname.slice(1).split("/")[0] || null;
    if (u.hostname === "youtube.com" || u.hostname.endsWith(".youtube.com")) {
      if (u.searchParams.get("v")) return u.searchParams.get("v");
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/);
      return m ? m[1] : null;
    }
  } catch {}
  return null;
}
const fmtDay = (iso) => { const d = new Date(iso + "T12:00:00");
  return isNaN(d) ? iso : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }); };

function renderDevlog(main) {
  if (!dl.data) { main.innerHTML = `<div class="empty">${dl.error ? esc(dl.error) : "Loading the devlog…"}</div>`; dlRefresh(); return; }
  // keep a half-typed edit when a background refresh re-renders
  const keep = dl.editing != null && $("#dlYt") ? { yt: $("#dlYt").value, title: $("#dlTitle").value, sum: $("#dlSum").value } : null;
  const bKeep = dl.bEditing != null && $("#bItem") ? B_FIELDS.map((k) => $("#" + k).value) : null;
  const spent = dl.data.budget.reduce((n, b) => n + (+b.amount || 0), 0);
  const days = [...dl.data.days].sort((a, b) => a.day - b.day);
  const nT = days.reduce((n, d) => n + (d.tickets || []).length, 0);
  const nV = days.filter((d) => ytId(d.youtube || "")).length;
  main.innerHTML = `
    <div class="dl-head"><div><div class="dl-eyebrow">BestProjectEver</div><h2>${dl.page === "budget" ? "Budget" : "Devlog"}</h2></div>
      <div class="dl-stats"><span><b>${days.length}</b>days</span><span><b>${nT}</b>tickets resolved</span><span><b>${nV}</b>videos</span><span><b>${money(spent)}</b>spent</span></div></div>
    ${dl.page === "budget" ? budgetHtml(spent) : `${days.length ? `<div class="dl-bars" aria-label="Tickets resolved per day">${days.map((d) => { const n = (d.tickets || []).length;
      return `<div class="dl-barrow"><span>Day ${d.day}</span><span class="dl-cells">${n ? "<i></i>".repeat(n) : "<em>none</em>"}</span><span>${n}</span></div>`; }).join("")}</div>` : ""}
    <div class="dl-list">${[...days].reverse().map(dayHtml).join("") ||
      `<div class="empty">No days yet. Run <code>/Day</code> in Claude to log the first one.</div>`}</div>`}`;
  if (keep) { $("#dlYt").value = keep.yt; $("#dlTitle").value = keep.title; $("#dlSum").value = keep.sum; }
  if (bKeep) B_FIELDS.forEach((k, i) => $("#" + k).value = bKeep[i]);
}

const B_FIELDS = ["bItem", "bAmt", "bDate", "bNote"];
function budgetHtml(spent) {
  const items = [...dl.data.budget].sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.id - b.id);
  const e = dl.bEditing === "new" ? { date: todayIso(), item: "", amount: "", note: "" } : items.find((b) => b.id === dl.bEditing);
  return `<section class="dl-budget" aria-label="Budget">
    <div class="dl-btop"><h3>Expenses</h3>${dl.bEditing == null ? `<button data-bedit="new">+ Add expense</button>` : ""}</div>
    ${items.length ? `<ul class="dl-items">${items.map((b) => `<li class="dl-item">
        <span>${esc(b.item)}</span><span class="amt">${money(+b.amount || 0, b.currency || "CAD")}</span>
        <button data-bedit="${b.id}" aria-label="Edit ${esc(b.item)}">Edit</button>
        <span class="sub">${esc(fmtDay(b.date))}${b.note ? ` · ${esc(b.note)}` : ""}</span></li>`).join("")}</ul>
      <div class="dl-total"><span>Total spent</span><span class="amt">${money(spent)}</span></div>`
      : `<div class="empty">Nothing spent yet.</div>`}
    ${e ? `<form class="dl-bform" data-bform>
      <div><label class="f" for="bItem">What</label><input type="text" id="bItem" value="${esc(e.item)}" placeholder="Claude Pro, 1 month" autocomplete="off"></div>
      <div><label class="f" for="bAmt">Amount (CAD)</label><input type="text" id="bAmt" inputmode="decimal" value="${esc(e.amount)}" placeholder="0.00" autocomplete="off"></div>
      <div><label class="f" for="bDate">Date</label><input type="text" id="bDate" value="${esc(e.date)}" placeholder="YYYY-MM-DD" autocomplete="off"></div>
      <div class="wide"><label class="f" for="bNote">Note <span class="muted">optional</span></label><input type="text" id="bNote" value="${esc(e.note || "")}" autocomplete="off"></div>
      <div class="wide"><div class="err" id="bErr"></div>
        <div class="dl-actions"><button type="submit" class="primary">Save</button><button type="button" data-bcancel>Cancel</button>
        ${dl.bEditing !== "new" ? `<button type="button" class="dl-del" data-bdel>Delete</button>` : ""}</div></div></form>` : ""}
  </section>`;
}

function dayHtml(d) {
  const id = ytId(d.youtube || ""), editing = dl.editing === d.day, done = d.tickets || [];
  const video = !id ? `<div class="empty dl-novideo">No video yet. Add one with <code>/Day &lt;link&gt;</code> or Edit.</div>`
    : dl.playing === d.day
      ? `<div class="dl-video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?autoplay=1&rel=0" title="Day ${d.day} video"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`
      : `<button class="dl-video dl-thumb" data-play="${d.day}" aria-label="Play the day ${d.day} video">
          <img src="https://i.ytimg.com/vi/${esc(id)}/hqdefault.jpg" alt="" loading="lazy"><span class="dl-play" aria-hidden="true">▶</span></button>`;
  return `<article class="dl-day">
    <div class="dl-tile" aria-hidden="true"><small>DAY</small><b>${d.day}</b></div>
    <div class="dl-card">
      <div class="dl-top"><span class="sub">${esc(fmtDay(d.date))}</span>${editing ? "" : `<button class="dl-edit" data-dledit="${d.day}">Edit</button>`}</div>
      <h3>${esc(d.title || "Untitled day")}</h3>
      ${(d.summary || []).length ? `<ul class="dl-sum">${d.summary.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
      ${video}
      ${id ? `<a class="sub dl-yt" href="${esc(d.youtube)}" target="_blank" rel="noopener">Open on YouTube ↗</a>` : ""}
      <div class="dl-tickets"><div class="dl-label">Tickets resolved (${done.length})</div>
        ${done.length ? `<ul>${done.map((t) => `<li><code>#${esc(t.id)}</code><span>${esc(t.title)}</span></li>`).join("")}</ul>` : `<div class="empty">None this day.</div>`}</div>
      ${editing ? `<form class="dl-form" data-dlform="${d.day}">
        <label class="f" for="dlYt">YouTube link</label><input type="text" id="dlYt" value="${esc(d.youtube || "")}" placeholder="https://youtu.be/…" autocomplete="off">
        <label class="f" for="dlTitle">Headline</label><input type="text" id="dlTitle" value="${esc(d.title || "")}">
        <label class="f" for="dlSum">Summary <span class="muted">one point per line</span></label><textarea id="dlSum">${esc((d.summary || []).join("\n"))}</textarea>
        <div class="err" id="dlErr"></div>
        <div class="dl-actions"><button type="submit" class="primary">Save</button><button type="button" data-dlcancel>Cancel</button></div></form>` : ""}
    </div></article>`;
}

document.addEventListener("click", (e) => {
  const p = e.target.closest("[data-play]");
  if (p) { dl.playing = +p.dataset.play; render(); return; }
  const ed = e.target.closest("[data-dledit]");
  if (ed) { dl.editing = +ed.dataset.dledit; render(); $("#dlYt")?.focus(); return; }
  if (e.target.closest("[data-dlcancel]")) { dl.editing = null; render(); return; }
  const be = e.target.closest("[data-bedit]");
  if (be) { dl.bEditing = be.dataset.bedit === "new" ? "new" : +be.dataset.bedit; render(); $("#bItem")?.focus(); return; }
  if (e.target.closest("[data-bcancel]")) { dl.bEditing = null; render(); return; }
  if (e.target.closest("[data-bdel]")) {
    const id = dl.bEditing, b = dl.data.budget.find((x) => x.id === id);
    if (!b || !confirm(`Remove "${b.item}" from the budget?`)) return;
    $("#bErr").textContent = "Saving…";
    dlChange(`Budget: remove ${b.item}`, (data) => { data.budget = data.budget.filter((x) => x.id !== id); })
      .then(() => { dl.bEditing = null; render(); }, (x) => { $("#bErr").textContent = x.message; });
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("[data-bform]"); if (!f) return;
  e.preventDefault();
  const item = $("#bItem").value.trim(), date = $("#bDate").value.trim(), note = $("#bNote").value.trim(),
    amount = Math.round(parseFloat($("#bAmt").value.replace(",", ".").replace(/[^\d.]/g, "")) * 100) / 100;
  if (!item) { $("#bErr").textContent = "Say what it was."; return; }
  if (!(amount >= 0)) { $("#bErr").textContent = "The amount should be a number, like 28.00."; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { $("#bErr").textContent = "Use a date like 2026-11-09."; return; }
  $("#bErr").textContent = "Saving…";
  const id = dl.bEditing;
  try {
    await dlChange(`Budget: ${item}`, (data) => {
      if (id === "new") data.budget.push({ id: Math.max(0, ...data.budget.map((b) => b.id || 0)) + 1, date, item, amount, currency: "CAD", note });
      else { const b = data.budget.find((x) => x.id === id); if (!b) throw new Error("That expense no longer exists");
        Object.assign(b, { date, item, amount, note }); }
    });
    dl.bEditing = null; render();
  } catch (x) { $("#bErr").textContent = x.message; }
});
document.addEventListener("submit", async (e) => {
  const f = e.target.closest("[data-dlform]"); if (!f) return;
  e.preventDefault();
  const day = +f.dataset.dlform, yt = $("#dlYt").value.trim();
  if (yt && !ytId(yt)) { $("#dlErr").textContent = "That isn't a YouTube video link. Use the link from YouTube's Share button."; return; }
  $("#dlErr").textContent = "Saving…";
  try {
    await dlSave(day, { youtube: yt, title: $("#dlTitle").value.trim(),
      summary: $("#dlSum").value.split("\n").map((s) => s.trim()).filter(Boolean) });
    dl.editing = null; render();
  } catch (x) { $("#dlErr").textContent = x.message; }
});
