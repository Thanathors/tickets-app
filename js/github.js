// Storage format, per-device settings and the GitHub contents API.
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ storage format (shared with tickets.py) ============
// { version: 1, nextId, tickets: [{ id, type: epic|task|bug, title, status: todo|in-progress|resolved,
//   epic: id|null, priority: 1-10|null (1 = highest), description, created, updated, archived }] }
const STATUSES = [["todo", "To do"], ["in-progress", "In progress"], ["resolved", "Resolved"]];
const STATUS_LABEL = Object.fromEntries(STATUSES);
const TYPES = [["task", "Task"], ["bug", "Bug"], ["epic", "Epic"]];
const PRIORITIES = Array.from({ length: 10 }, (_, i) => i + 1); // 1 = highest
const prioOptions = (sel, none = "No priority") => `<option value="">${none}</option>` +
  PRIORITIES.map((p) => `<option value="${p}" ${sel === p ? "selected" : ""}>P${p}${p === 1 ? " (highest)" : ""}</option>`).join("");
// higher priority first; tickets without one go last, then by id
const byPriority = (a, b) => (a.priority ?? 99) - (b.priority ?? 99) || a.id - b.id;
const POLL_MS = 30000;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const now = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const setVar = (k, v) => document.documentElement.style.setProperty(k, v);

// ============ settings (per device) ============
const cfg = JSON.parse(localStorage.getItem("tickets.cfg") || "{}");
cfg.branch ||= "main"; cfg.path ||= "tickets.json"; cfg.api ||= "https://api.github.com";
const saveCfg = () => localStorage.setItem("tickets.cfg", JSON.stringify(cfg));
const configured = () => cfg.owner && cfg.repo && cfg.token;

// ============ GitHub contents API ============
const fileUrl = (path = cfg.path) => `${cfg.api}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path}`;
const headers = () => ({ Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github+json" });

function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function fetchRemote(path) {
  const r = await fetch(`${fileUrl(path)}?ref=${encodeURIComponent(cfg.branch)}`, { headers: headers(), cache: "no-store" });
  if (r.status === 404) return { data: null, sha: null };  // not made yet: each file fills in its own empty shape
  if (r.status === 401) throw new Error("GitHub rejected the token — check Settings");
  if (!r.ok) throw new Error(`GitHub error ${r.status}`);
  const j = await r.json();
  return { data: JSON.parse(b64decode(j.content)), sha: j.sha };
}

async function pushRemote(text, sha, message, path) {
  const body = { message, content: b64encode(text), branch: cfg.branch };
  if (sha) body.sha = sha;
  const r = await fetch(fileUrl(path), { method: "PUT", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.status === 409 || r.status === 422) { const e = new Error("conflict"); e.conflict = true; throw e; }
  if (r.status === 401 || r.status === 403) throw new Error("GitHub refused the write — the token needs Contents: read & write");
  if (!r.ok) throw new Error(`GitHub error ${r.status}`);
  return (await r.json()).content.sha;
}

const serialize = (data) => JSON.stringify(data, null, 2) + "\n";
