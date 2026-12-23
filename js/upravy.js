// Úprava libovolného textu na webu (pro přihlášeného správce).
// Uloženo v tabulce settings, klíč "texty": JSON {"původní text":"nový text"}.
const SKIP = 'script,style,textarea,input,select,dialog,svg,[data-noxl],.upr-ui,#adminbar';
const ORIG = new WeakMap();
let cfg = null, mode = false, lastJson = '';
const origOf = (n) => (ORIG.has(n) ? ORIG.get(n) : n.data);
const getMap = () => { try { const m = JSON.parse(cfg.getRaw() || '{}'); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };

function fixNode(n, map) {
  const p = n.parentElement; if (!p || p.closest(SKIP)) return;
  const o = origOf(n), k = o.trim(); if (!k) return;
  const v = Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null;
  if (v != null && v !== '') { const nd = o.replace(k, () => v); if (n.data !== nd) { ORIG.set(n, o); n.data = nd; } }
  else if (ORIG.has(n) && n.data !== o) { n.data = o; ORIG.delete(n); }
}
export function apply() {
  if (!cfg) return;
  const map = getMap(); const j = JSON.stringify(map);
  if (j === '{}' && lastJson === '{}') return; lastJson = j;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) fixNode(n, map);
}
function textAt(e) {
  let n = null;
  try { if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(e.clientX, e.clientY); n = r && r.startContainer; } else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(e.clientX, e.clientY); n = p && p.offsetNode; } } catch { /* nic */ }
  if (n && n.nodeType === 3 && n.data.trim() && e.target.contains(n) && !n.parentElement.closest(SKIP)) return n;
  const w = document.createTreeWalker(e.target, NodeFilter.SHOW_TEXT); let x;
  while ((x = w.nextNode())) if (x.data.trim() && !x.parentElement.closest(SKIP)) return x;
  return null;
}
function editText(node) {
  const { esc } = cfg; const o = origOf(node).trim(), cur = node.data.trim(), map = getMap();
  const has = Object.prototype.hasOwnProperty.call(map, o);
  const d = document.getElementById('dlg');
  d.innerHTML = `<div class="dlg" data-noxl><h2 class="sub">Upravit text</h2><p class="hint" style="margin:0">Změna platí všude na webu, kde je přesně stejný text.</p><p style="margin:0"><b>Původní:</b> ${esc(o)}</p><form id="uprf" class="stack" style="gap:12px"><div class="fld"><label for="upt">Nový text</label><textarea id="upt" name="t" maxlength="3000" style="min-height:${cur.length > 120 ? 220 : 90}px">${esc(cur)}</textarea></div><div id="uperr"></div><div class="ctl"><button class="btn primary" type="submit">Uložit</button>${has ? '<button class="btn" type="button" id="uprs">Vrátit původní</button>' : ''}<button class="btn" type="button" id="upc">Zrušit</button></div></form></div>`;
  d.showModal();
  const save = async (v) => {
    const m = { ...getMap() }; if (v == null || v === o) delete m[o]; else m[o] = v;
    try { await cfg.save(m); d.close(); apply(); } catch (er) { document.getElementById('uperr').innerHTML = `<div class="msg err">Uložení se nepovedlo: ${esc(er.message || '')}</div>`; }
  };
  document.getElementById('upc').onclick = () => d.close();
  document.getElementById('uprf').onsubmit = (e) => { e.preventDefault(); const v = e.target.t.value.trim(); save(v || null); };
  document.getElementById('uprs')?.addEventListener('click', () => save(null));
}
function setMode(on) {
  mode = on; document.body.classList.toggle('upr-txt', on);
  let bar = document.getElementById('upr-bar');
  if (on) { if (!bar) { bar = document.createElement('div'); bar.id = 'upr-bar'; bar.className = 'upr-ui'; document.body.append(bar); } bar.innerHTML = '<span>Ťukněte na text, který chcete změnit.</span><button type="button" class="btn sm primary" id="upr-done">Hotovo</button>'; document.getElementById('upr-done').onclick = () => setMode(false); }
  else bar?.remove();
}
export function ui() {
  let b = document.getElementById('upr-fab');
  if (!cfg.isAdmin()) { b?.remove(); document.getElementById('upr-bar')?.remove(); document.body.classList.remove('upr-txt'); mode = false; return; }
  if (!b) {
    b = document.createElement('div'); b.id = 'upr-fab'; b.className = 'upr-ui';
    b.innerHTML = '<button type="button" class="upr-btn" aria-label="Úprava textů na stránce" title="Upravit texty na stránce">🛠️ Upravit texty</button>';
    document.body.append(b); b.firstChild.onclick = () => setMode(!mode);
  }
}
export function init(c) {
  cfg = c;
  document.addEventListener('click', (e) => {
    if (!mode || e.target.closest('.upr-ui,dialog')) return;
    e.preventDefault(); e.stopPropagation();
    const n = textAt(e); if (n) editText(n);
  }, true);
}
