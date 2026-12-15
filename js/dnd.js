// Drag and drop on the Board (pointer events: mouse, pen, touch long-press).
// Loaded by index.html as a plain script: all the files share one global scope and run in the order listed there.

// ============ drag & drop ============
// Pointer events, so it works with a mouse, a pen and a finger. A mouse picks a card up after a small move;
// a finger after a long-press, so a normal swipe still scrolls. On a phone only one column shows, so while
// dragging the column tabs are drop targets too (hovering one switches to that column).
const DRAG_PX = 6, HOLD_MS = 300, HOLD_SLOP = 10, TAB_HOVER_MS = 550, EDGE = 56;
let press = null;      // a pointer is down on a card, not dragging yet
let noClickUntil = 0;  // swallow the click that follows a drop (it lands on the board, never elsewhere)
const swallowClick = () => { noClickUntil = Date.now() + 300; };
document.addEventListener("click", (e) => {
  if (Date.now() < noClickUntil && e.target.closest?.("#main")) { noClickUntil = 0; e.stopImmediatePropagation(); e.preventDefault(); }
}, true);

document.addEventListener("pointerdown", (e) => {
  noClickUntil = 0;  // a new press: its click is a real one
  const el = e.target.closest("#main [data-sel]");
  if (!el || state.drag || state.selecting || !e.isPrimary || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const card = el.matches(".board .card") ? el : null, touch = e.pointerType === "touch";
  if (!card && !touch) return;  // list rows: only a finger's long-press does something (starts select mode)
  press = { id: +el.dataset.sel, card, x: e.clientX, y: e.clientY, pid: e.pointerId, touch };
  if (touch) press.timer = setTimeout(() => {
    if (!press) return;
    press.held = true; navigator.vibrate?.(12);
    if (card) startDrag(press.x, press.y);  // a card: pick it up (letting go without moving selects it instead)
    else { startSelect(press.id); noClickUntil = Infinity; }
  }, HOLD_MS);
});
addEventListener("pointermove", (e) => {
  if (state.drag) { if (e.pointerId === state.drag.pid) dragMove(e.clientX, e.clientY); return; }
  if (!press || e.pointerId !== press.pid) return;
  const d = Math.hypot(e.clientX - press.x, e.clientY - press.y);
  if (press.touch) { if (!press.held && d > HOLD_SLOP) cancelPress(); }  // moved before the hold ended: it's a scroll
  else if (d > DRAG_PX) startDrag(e.clientX, e.clientY);
});
addEventListener("pointerup", (e) => {
  if (state.drag && e.pointerId === state.drag.pid) endDrag(true);
  else if (press && e.pointerId === press.pid) { if (press.held) swallowClick(); cancelPress(); }
});
addEventListener("pointercancel", (e) => {
  if (state.drag && e.pointerId === state.drag.pid) endDrag(false);
  else if (press && e.pointerId === press.pid) cancelPress();
});
// once a card is picked up by a finger, the page must not scroll under it (touch-action can't change mid-gesture)
document.addEventListener("touchmove", (e) => { if (state.drag) e.preventDefault(); }, { passive: false });
document.addEventListener("contextmenu", (e) => { if ((press || state.drag || state.selecting) && e.target.closest("#main [data-sel]")) e.preventDefault(); });
function cancelPress() { if (press) clearTimeout(press.timer); press = null; }

function startDrag(x, y) {
  const { card, id, pid, touch, x: sx, y: sy } = press;
  cancelPress();
  if (!card.isConnected) return;
  const r = card.getBoundingClientRect();
  const ghost = card.cloneNode(true);
  ghost.classList.add("ghost");
  ghost.removeAttribute("data-open"); ghost.removeAttribute("data-id"); ghost.removeAttribute("tabindex");
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.width = r.width + "px";
  document.body.append(ghost);
  card.classList.add("dragging");
  document.body.classList.add("dragging");
  getSelection()?.removeAllRanges();
  state.drag = { id, card, ghost, pid, touch, dx: sx - r.left, dy: sy - r.top, sx, sy, x, y, moved: false, target: null, tabTimer: null };
  dragMove(x, y);
  requestAnimationFrame(autoScroll);
}

function dragMove(x, y) {
  const d = state.drag;
  d.x = x; d.y = y;
  if (Math.hypot(x - d.sx, y - d.sy) > DRAG_PX) d.moved = true;
  d.ghost.style.transform = `translate(${x - d.dx}px, ${y - d.dy}px) rotate(1.5deg)`;
  const el = document.elementFromPoint(x, y);
  let target = el?.closest("#main .tabs button[data-col]") || el?.closest("#main .board .col") || null;
  // on the tab bar but between (or just above) two buttons: the one under the finger's x
  if (!target && el?.closest("#main .tabs")) target = [...document.querySelectorAll("#main .tabs button[data-col]")]
    .find((b) => { const r = b.getBoundingClientRect(); return x >= r.left && x <= r.right; }) || null;
  if (target === d.target) return;
  d.target?.classList.remove("drop");
  target?.classList.add("drop");
  d.target = target;
  clearTimeout(d.tabTimer);
  const col = target?.dataset.col;
  if (col && col !== state.mobileCol) d.tabTimer = setTimeout(() => showMobileCol(col), TAB_HOVER_MS);
}

// switch the phone's visible column without re-rendering (the card being dragged must stay)
function showMobileCol(s) {
  state.mobileCol = s;
  document.querySelectorAll("#main .board .col").forEach((c) => c.classList.toggle("show", c.dataset.status === s));
  document.querySelectorAll("#main .tabs button").forEach((b) => b.classList.toggle("on", b.dataset.col === s));
}

// scroll while the pointer is near the top (below the sticky header and tabs) or bottom of the screen
function autoScroll() {
  const d = state.drag; if (!d) return;
  const tabs = $("#main .tabs");
  const top = Math.max($("header").getBoundingClientRect().bottom, tabs?.offsetParent ? tabs.getBoundingClientRect().bottom : 0);
  let v = 0;
  if (d.y > top && d.y < top + EDGE) v = -(top + EDGE - d.y);
  else if (d.y > innerHeight - EDGE) v = d.y - (innerHeight - EDGE);
  if (v) { scrollBy(0, Math.sign(v) * Math.min(18, Math.ceil(Math.abs(v) / 3))); d.target = d.target && d.target.isConnected ? d.target : null; dragMove(d.x, d.y); }
  requestAnimationFrame(autoScroll);
}

function endDrag(drop) {
  const d = state.drag; if (!d) return;
  state.drag = null;
  clearTimeout(d.tabTimer);
  d.ghost.remove(); d.card.classList.remove("dragging"); d.target?.classList.remove("drop");
  document.body.classList.remove("dragging");
  swallowClick();
  const t = byId(d.id), tgt = drop && d.moved ? d.target : null;
  if (t && tgt) {
    // a column tab keeps the lane; a cell sets the column and, through its lane, the epic
    const status = tgt.dataset.col || tgt.dataset.status;
    const epic = tgt.dataset.col ? t.epic ?? null : tgt.dataset.epic ? +tgt.dataset.epic : null;
    const patch = {};
    if (t.status !== status) patch.status = status;
    if ((t.epic ?? null) !== epic) patch.epic = epic;
    const what = [patch.status && `→ ${STATUS_LABEL[status]}`, "epic" in patch && `→ ${epic != null ? byId(epic)?.title ?? "epic" : "no epic"}`];
    if (Object.keys(patch).length) { update(t.id, patch, what.filter(Boolean).join(", ")); return; }
  }
  if (t && d.touch && !d.moved && drop) { startSelect(t.id); return; }
  render();
}
