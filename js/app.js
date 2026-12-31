import { SUPABASE_URL, SUPABASE_ANON_KEY, BUCKET } from './config.js';
import * as Upr from './upravy.js';

const DEMO = !SUPABASE_URL || !SUPABASE_ANON_KEY;
let sb = null;
let session = null;
const DB = { items: [], settings: {} };

/* ---------- pomocné ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safe = (u) => { u = String(u || '').trim(); return /^(https?:\/\/|media\/|\/|mailto:|tel:|#)/i.test(u) ? esc(u) : ''; };
const isAdmin = () => !!session;
const DEFAULTS = { dotace_intro: 'Přehled dotací a finanční podpory, které sbor získal. Všem, kdo nás podporují, děkujeme.', prevence_intro: 'Praktické rady, jak předcházet požárům a co dělat, když se něco stane.', nabor_text: 'Chceš se stát hasičem? Zveme děti i dospělé. Přijď se za námi podívat a rádi tě mezi sebou uvítáme.' };
const S = (k) => DB.settings[k] ?? (k === 'nabor_mladi' ? S('sbor_mladi') : k === 'nabor_dospeli' ? S('sbor_dospeli') : DEFAULTS[k]) ?? '';
const miniName = (n) => n.replace(/\.[^./]+$/, '') + '.jpg';
const thumb = (u) => {
  u = String(u || '');
  if (/^media\/(?!mini\/)[^/]+\.(jpe?g|png)$/i.test(u)) return 'media/mini/' + miniName(u.slice(6));
  const m = /^(.*\/storage\/v1\/object\/public\/[^/]+\/)([^/]+\.(?:jpe?g|png|webp))$/i.exec(u);
  return m ? m[1] + 'mini/' + miniName(m[2]) : u;
};
document.addEventListener('error', (e) => { const t = e.target; if (t && t.tagName === 'IMG' && t.dataset.full && t.getAttribute('src') !== t.dataset.full) t.src = t.dataset.full; }, true);
const today = () => new Date().toISOString().slice(0, 10);
const plain = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const col = (c) => DB.items.filter((x) => x.collection === c).sort((a, b) => a.sort - b.sort);
const cz = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${+m[3]}. ${+m[2]}. ${m[1]}` : (iso || ''); };
const nl = (t) => esc(t);
const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
const cells = (l) => l.split('|').map((x) => x.trim());
const telhref = (t) => 'tel:' + String(t).replace(/[^+\d]/g, '');

/* ---------- konfigurace sbírek (veřejné stránky i administrace) ---------- */
const F = {
  text: (k, l, h) => ({ k, l, t: 'text', h }),
  area: (k, l, h) => ({ k, l, t: 'textarea', h }),
  url: (k, l, h) => ({ k, l, t: 'url', h }),
  img: (k, l, h) => ({ k, l, t: 'image', h }),
  imgs: (k, l, h) => ({ k, l, t: 'images', h }),
  date: (k, l, h) => ({ k, l, t: 'date', h }),
  vids: (k, l, h) => ({ k, l, t: 'videos', h }),
  sel: (k, l, o) => ({ k, l, t: 'select', o }),
  post: (k, l, h) => ({ k, l, t: 'post', h }),
  file: (k, l, h) => ({ k, l, t: 'file', h }),
};
const COLS = {
  posts: { label: 'Aktuality', one: 'příspěvek', byDate: true, f: [F.date('date', 'Datum'), F.text('title', 'Nadpis'), F.area('text', 'Text', 'Nový řádek zůstane zachován.'), F.imgs('photos', 'Fotky a plakáty (zobrazí se pod textem)'), F.vids('videos', 'Videa', 'Jedno video na řádek: Název | https://youtu.be/…'), F.url('album', 'Odkaz na fotoalbum'), F.sel('status', 'Stav', [['pub', 'Zveřejněno'], ['draft', 'Koncept (návštěvníci ho nevidí)']])], name: (d) => d.title, sub: (d) => (d.status === 'draft' ? 'KONCEPT · ' : '') + cz(d.date) },
  events: { label: 'Kalendář akcí', one: 'akci', byDate: true, f: [F.date('date', 'Datum'), F.text('time', 'Čas (nepovinné)', 'Např. 14:00'), F.text('title', 'Název akce'), F.text('place', 'Místo (nepovinné)'), F.area('text', 'Popis (nepovinné)'), F.url('url', 'Odkaz (nepovinné)')], name: (d) => d.title, sub: (d) => cz(d.date) },
  zasahy: { label: 'Výjezdy jednotky', one: 'výjezd', byDate: true, f: [F.date('date', 'Datum'), F.text('kind', 'Druh události', 'Např. Požár, Technická pomoc, Povodeň'), F.text('place', 'Místo'), F.area('text', 'Popis (nepovinné)')], name: (d) => `${d.kind} – ${d.place}`, sub: (d) => cz(d.date) },
  dotace: { label: 'Dotace a podpora', one: 'dotaci', f: [F.text('year', 'Rok'), F.text('title', 'Název dotace nebo programu'), F.text('provider', 'Poskytovatel (obec, kraj, nadace…)'), F.text('amount', 'Částka', 'Např. 80 000 Kč'), F.area('text', 'Na co byla využita'), F.url('url', 'Odkaz (nepovinné)')], name: (d) => `${d.year} – ${d.title}`, sub: (d) => `${d.provider || ''} ${d.amount || ''}`.trim() },
  vybaveni: { label: 'Vybavení jednotky', one: 'vybavení', f: [F.text('category', 'Skupina', 'Např. Dýchací technika, Hadice, Záchrana osob'), F.text('title', 'Název'), F.area('text', 'Popis (nepovinné)')], name: (d) => d.title, sub: (d) => d.category },
  cviceni: { label: 'Cvičení jednotky', one: 'cvičení', byDate: true, f: [F.date('date', 'Datum'), F.text('title', 'Název cvičení'), F.area('text', 'Popis (nepovinné)')], name: (d) => d.title, sub: (d) => cz(d.date) },
  prevence: { label: 'Prevence a rady', one: 'radu', f: [F.text('title', 'Nadpis'), F.area('text', 'Text')], name: (d) => d.title },
  docs: { label: 'Dokumenty ke stažení', one: 'dokument', f: [F.text('title', 'Název dokumentu'), F.file('file', 'Soubor (PDF, Word…)'), F.text('note', 'Poznámka (nepovinné)')], name: (d) => d.title, sub: (d) => d.note },
  albums: { label: 'Fotogalerie – alba', one: 'album', f: [F.text('date', 'Datum nebo rok'), F.text('title', 'Název'), F.url('url', 'Odkaz na album')], name: (d) => d.title, sub: (d) => d.date },
  posters: { label: 'Fotogalerie – plakáty', one: 'plakát', f: [F.img('image', 'Plakát'), F.text('title', 'Popis pod plakátem')], name: (d) => d.title },
  vybor: { label: 'Výkonný výbor', one: 'člena', f: [F.text('role', 'Funkce'), F.text('name', 'Jméno'), F.text('group', 'Skupina (nepovinné)', 'Podle ní se členové rozbalují do kolonek. Když nevyplníte, zařadí se podle funkce.')], name: (d) => d.name, sub: (d) => d.role },
  jednotka: { label: 'Zásahová jednotka', one: 'člena', f: [F.text('role', 'Funkce'), F.text('name', 'Jméno')], name: (d) => d.name, sub: (d) => d.role },
  kontakty: { label: 'Kontakty sboru', one: 'kontakt', f: [F.text('role', 'Funkce'), F.text('name', 'Jméno'), F.text('phone', 'Telefon (nepovinné)')], name: (d) => d.name, sub: (d) => d.role },
  historie: { label: 'Historie sboru', one: 'záznam', f: [F.text('year', 'Rok'), F.area('text', 'Text'), F.img('image', 'Fotka (nepovinné)')], name: (d) => d.year, sub: (d) => d.text.slice(0, 80) },
  akce: { label: 'Akce v průběhu roku', one: 'akci', f: [F.text('text', 'Akce'), F.post('post', 'Aktualita k akci', 'Kam se přejde po kliknutí. Když nevyberete, web najde nejnovější aktualitu podle názvu akce.')], name: (d) => d.text },
  vozidla: { label: 'Technika – vozidla', one: 'vozidlo', f: [F.text('kicker', 'Druh'), F.text('title', 'Název'), F.text('subtitle', 'Podtitulek'), F.area('specs', 'Parametry', 'Jeden na řádek: Název | Hodnota')], name: (d) => d.title },
  vozidla_historie: { label: 'Technika – vozidla v historii', one: 'vozidlo', f: [F.text('text', 'Vozidlo')], name: (d) => d.text },
  vysledky: { label: 'Soutěž – výsledky', one: 'tabulku', f: [F.sel('kind', 'Druh', [['pohar', 'O pohár starosty obce'], ['mladi', 'Mladí hasiči (přehled soutěží)']]), F.text('year', 'Rok'), F.text('category', 'Kategorie (např. Mladší žáci)'), F.text('columns', 'Záhlaví sloupců', 'Odděl svislou čarou: Pořadí | Družstvo | LP | PP'), F.area('rows', 'Řádky tabulky', 'Jeden řádek na jednu řadu tabulky, buňky odděl svislou čarou |')], name: (d) => `${d.year} – ${d.category}`, sub: (d) => (d.kind === 'pohar' ? 'Pohár starosty obce' : 'Mladí hasiči') },
  partners: { label: 'Partneři', one: 'partnera', f: [F.img('logo', 'Logo'), F.text('title', 'Nadpis'), F.area('text', 'Text')], name: (d) => d.title },
  sponsors: { label: 'Sponzoři', one: 'sponzora', f: [F.text('name', 'Název'), F.url('url', 'Web (nepovinné)'), F.img('logo', 'Logo (nepovinné)')], name: (d) => d.name },
  links: { label: 'Odkazy', one: 'odkaz', f: [F.text('title', 'Název'), F.url('url', 'Adresa')], name: (d) => d.title },
  obec: { label: 'Obec Krásná – texty', one: 'blok', f: [F.text('title', 'Nadpis'), F.area('text', 'Text')], name: (d) => d.title },
};
const SETTINGS = [
  ['Úvodní stránka', [['hero_kicker', 'Malý nadpis'], ['hero_title', 'Hlavní nadpis'], ['hero_sub', 'Podnadpis'], ['hero_text', 'Úvodní text', 1], ['partners_home_title', 'Nadpis bloku s partnery'], ['mas_text', 'Text o projektu MAS', 1], ['mas_image', 'Obrázek MAS', 'img']]],
  ['O sboru', [['sbor_jednotka', 'Jednotka', 1], ['sbor_mladi', 'Mladí hasiči (krátce)', 1], ['sbor_dospeli', 'Dospělí', 1], ['sbor_pohar', 'Pohár starosty', 1], ['sbor_mladi_text', 'Naši mladí hasiči', 1], ['home_banner_image', 'Fotka mladých hasičů', 'img'], ['clenska_zakladna', 'Členská základna', 1]]],
  ['Dotace a prevence', [['dotace_intro', 'Dotace – úvod', 1], ['prevence_intro', 'Prevence – úvod', 1]]],
  ['Číslo účtu a sociální sítě', [['kontakt_ucet', 'Číslo účtu'], ['soc_facebook', 'Facebook (celá adresa)'], ['soc_instagram', 'Instagram (celá adresa)'], ['soc_youtube', 'YouTube (celá adresa)']]],
  ['Nábor', [['nabor_text', 'Úvodní text', 1], ['nabor_mladi', 'Pro děti', 1], ['nabor_dospeli', 'Pro dospělé', 1]]],
  ['Kontakty', [['kontakt_adresa', 'Adresa sboru'], ['kontakt_ico', 'IČO a právní forma'], ['kontakt_email', 'E-mail sboru'], ['ou_adresa', 'Obecní úřad – adresa'], ['ou_hodiny', 'Obecní úřad – hodiny'], ['ou_email', 'Obecní úřad – e-mail'], ['ou_tel', 'Obecní úřad – telefony'], ['ou_web', 'Obecní úřad – web']]],
  ['Úvody stránek a patička', [['technika_intro', 'Technika – úvod', 1], ['foto_intro', 'Fotogalerie – úvod', 1], ['soutez_intro', 'Soutěž – úvod', 1], ['footer1', 'Patička – řádek 1'], ['footer2', 'Patička – řádek 2']]],
];

/* ---------- data ---------- */
async function load() {
  if (DEMO) {
    const j = await (await fetch('data/seed.json')).json();
    DB.items = j.items.map((x, i) => ({ id: 'd' + i, ...x }));
    DB.settings = j.settings;
    return;
  }
  const a = await sb.from('items').select('id,collection,sort,data').order('sort');
  const b = await sb.from('settings').select('key,value');
  if (a.error || b.error) throw new Error((a.error || b.error).message);
  DB.items = a.data.map((x) => ({ id: x.id, collection: x.collection, sort: x.sort, ...{ data: x.data } }));
  DB.settings = Object.fromEntries(b.data.map((x) => [x.key, x.value]));
}
const data = (x) => x.data;

/* ---------- navigace ---------- */
const NAV_MORE = [['/partneri', 'Partneři'], ['/sponzori', 'Sponzoři'], ['/dotace', 'Dotace'], ['/nabor', 'Nábor'], ['/odkazy', 'Odkazy']];
const NAV = [['/', 'Úvod'], ['/aktuality', 'Aktuality'], ['/akce', 'Akce'], ['/sbor', 'O sboru'], ['/technika', 'Technika'], ['/vyjezdy', 'Výjezdy'], ['/fotogalerie', 'Fotogalerie'], ['/soutez', 'Soutěž'], ['/prevence', 'Prevence'], ['/kontakty', 'Kontakty a obec']];
const route = () => { const h = location.hash.replace(/^#/, '') || '/'; const p = h.split('/').filter(Boolean); return { path: '/' + (p[0] || ''), parts: p, h }; };
function chrome() {
  const r = route();
  const lk = ([p, l]) => `<a href="#${p}" class="${r.path === p || (p === '/' && r.h === '/') ? 'on' : ''}"${r.path === p ? ' aria-current="page"' : ''}>${l}</a>`;
  const moreOn = NAV_MORE.some(([p]) => p === r.path);
  $('#nav').innerHTML = NAV.map(lk).join('') + `<div class="more"><button type="button" class="${moreOn ? 'on' : ''}" id="morebtn" aria-expanded="false" aria-haspopup="true">Více ▾</button><div class="more-menu" id="moremenu">${NAV_MORE.map(lk).join('')}</div></div>`;
  $('#morebtn').onclick = (e) => { e.stopPropagation(); const o = $('#moremenu').classList.toggle('open'); $('#morebtn').setAttribute('aria-expanded', o); };
  const soc = [['soc_facebook', 'Facebook'], ['soc_instagram', 'Instagram'], ['soc_youtube', 'YouTube']].filter(([k]) => safe(S(k)));
  $('#fsoc').innerHTML = soc.map(([k, l]) => `<a href="${safe(S(k))}" target="_blank" rel="noopener">${l}</a>`).join(' · ');
  $('#f1').textContent = S('footer1'); $('#f2').textContent = S('footer2');
  $('#loginlink').textContent = isAdmin() ? 'Správa webu' : 'Přihlásit se';
  const ab = $('#adminbar');
  if (isAdmin()) {
    ab.hidden = false;
    ab.innerHTML = `<div class="wrap"><span>Přihlášen: ${esc(session.user.email)}</span><a href="#/admin">Správa obsahu</a><button class="btn sm" id="logout">Odhlásit</button></div>`;
    $('#logout').onclick = async () => { await sb.auth.signOut(); };
  } else ab.hidden = true;
}
const manage = (c, text) => (isAdmin() ? `<div class="ctl"><a class="btn sm primary" href="#/admin/${c}">${text || 'Upravit: ' + COLS[c].label}</a></div>` : '');
const manageSet = () => (isAdmin() ? `<div class="ctl"><a class="btn sm primary" href="#/admin/settings">Upravit texty stránky</a></div>` : '');

/* ---------- veřejné stránky ---------- */
const excerpt = (t) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > 170 ? t.slice(0, 167).replace(/\s\S*$/, '') + '…' : t; };
const postsSorted = () => col('posts').filter((p) => isAdmin() || p.data.status !== 'draft').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || '') || a.sort - b.sort);
const postCard = (p) => { const d = p.data; return `<a class="post" href="#/aktuality/${p.id}"><span class="in"><span class="d">${d.status === 'draft' ? 'KONCEPT · ' : ''}${cz(d.date)}</span><span class="t">${esc(d.title)}</span><span class="m">${esc(excerpt(d.text))}</span><span class="more">Číst celé</span></span>${d.photos?.[0] ? `<img src="${safe(thumb(d.photos[0]))}" data-full="${safe(d.photos[0])}" alt="" loading="lazy" decoding="async">` : ''}</a>`; };
const tel = (t) => (t ? `<a href="${telhref(t)}">${esc(t)}</a>` : '');

function pHome() {
  const posts = postsSorted().slice(0, 4);
  const pr = col('partners').slice(0, 3);
  return `<section class="hero"><div class="wrap"><div class="k">${esc(S('hero_kicker'))}</div><h1>${esc(S('hero_title'))}<br>${esc(S('hero_sub'))}</h1><p>${esc(S('hero_text'))}</p><a class="btn primary" href="#/kontakty">Kontaktujte nás</a>${manageSet()}</div></section>
<div class="wrap pad stack">${upcoming().length ? `<h2 class="sec">Nejbližší akce</h2><div class="row">${upcoming().slice(0, 3).map(eventCard).join('')}</div><div><a class="btn" href="#/akce">Celý kalendář</a></div>` : ''}<h2 class="sec">Aktuality</h2><div class="row">${posts.map(postCard).join('')}</div><div><a class="btn" href="#/aktuality">Všechny aktuality</a></div>
<h2 class="sec" style="margin-top:24px">${esc(S('partners_home_title'))}</h2><div class="row">${pr.map((p) => `<div class="card">${p.data.logo ? `<img class="logo" src="${safe(p.data.logo)}" alt="">` : ''}<b>${esc(p.data.title)}</b><span>${esc(String(p.data.text).split('\n')[0])}</span></div>`).join('')}</div>
<div class="card red" style="max-width:820px">${S('mas_image') ? `<img class="logo" src="${safe(S('mas_image'))}" alt="">` : ''}<b>Hasič jako sport i kultura v obci</b><span>${esc(S('mas_text'))}</span></div></div>`;
}
function postsList() {
  const q = plain(state.q).trim();
  const all = postsSorted();
  let list;
  if (q) list = all.filter((p) => plain(p.data.title + ' ' + p.data.text).includes(q));
  else { const years = [...new Set(all.map((p) => (p.data.date || '').slice(0, 4)))].filter(Boolean).sort().reverse(); const y = state.year && years.includes(state.year) ? state.year : years[0]; list = all.filter((p) => (p.data.date || '').startsWith(y)); }
  return list.length ? list.map(postCard).join('') : '<p>Nic nenalezeno.</p>';
}
function pPosts() {
  const all = postsSorted();
  const years = [...new Set(all.map((p) => (p.data.date || '').slice(0, 4)))].filter(Boolean).sort().reverse();
  const y = state.year && years.includes(state.year) ? state.year : years[0];
  const q = state.q || '';
  return `<div class="wrap pad stack"><h1 class="big">Aktuality</h1>${manage('posts', '+ Přidat / upravit aktuality')}<div class="fld" style="max-width:420px"><label for="q">Hledat v aktualitách</label><input id="q" type="search" value="${esc(q)}" placeholder="např. Drakiáda"></div><div class="years" id="yrs" ${q ? 'hidden' : ''}>${years.map((v) => `<button data-year="${v}" class="${v === y ? 'on' : ''}">${v}</button>`).join('')}</div><div class="row" id="plist">${postsList()}</div></div>`;
}
function pPost(id) {
  const p = DB.items.find((x) => String(x.id) === String(id) && x.collection === 'posts');
  if (!p || (p.data.status === 'draft' && !isAdmin())) return `<div class="wrap pad"><p>Příspěvek nebyl nalezen.</p><a class="btn" href="#/aktuality">Zpět na aktuality</a></div>`;
  const d = p.data;
  return `<div class="wrap pad stack" style="max-width:860px"><div><a class="btn" href="#/aktuality">Zpět na aktuality</a></div>
<div class="stack" style="gap:8px"><span class="kick">${cz(d.date)}</span><h1 style="font-size:3.5rem;font-weight:700">${esc(d.title)}</h1></div>
${isAdmin() ? `<div class="ctl"><button class="btn sm primary" data-edit="posts:${p.id}">Upravit</button><button class="btn sm danger" data-del="${p.id}">Smazat</button></div>` : ''}
${d.text ? `<div class="prose">${esc(d.text)}</div>` : ''}
<div class="photos">${(d.photos || []).map((u) => `<img data-lb="${safe(u)}" tabindex="0" src="${safe(u)}" alt="${esc(d.title)}" loading="lazy">`).join('')}</div>
${d.album ? `<div><a href="${safe(d.album)}" rel="noopener" target="_blank"><b>Fotoalbum</b></a></div>` : ''}
<div class="stack" style="gap:8px">${(d.videos || []).map((v) => `<a href="${safe(v.u)}" rel="noopener" target="_blank"><b>▶ Video: ${esc(v.t)}</b></a>`).join('')}</div></div>`;
}
const upcoming = () => col('events').filter((e) => (e.data.date || '') >= today()).sort((a, b) => (a.data.date || '').localeCompare(b.data.date || '') || String(a.data.time).localeCompare(String(b.data.time)));
const eventCard = (e) => { const d = e.data; return `<div class="card red"><span class="kick">${cz(d.date)}${d.time ? ' · ' + esc(d.time) : ''}</span><h3 class="sub" style="font-size:1.625rem">${esc(d.title)}</h3>${d.place ? `<b>${esc(d.place)}</b>` : ''}${d.text ? `<span style="white-space:pre-line">${esc(d.text)}</span>` : ''}${d.url ? `<a href="${safe(d.url)}" target="_blank" rel="noopener">Více informací</a>` : ''}</div>`; };
function pEvents() {
  const up = upcoming();
  const past = col('events').filter((e) => (e.data.date || '') < today()).sort((a, b) => (b.data.date || '').localeCompare(a.data.date || '')).slice(0, 12);
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Akce</h1>${manage('events')}
${up.length ? `<div class="row">${up.map(eventCard).join('')}</div>` : '<p>Zatím nejsou naplánované žádné akce.</p>'}
${past.length ? `<h2 class="sec">Proběhlé akce</h2><div>${past.map((e) => `<div class="hist"><b style="font-size:1.375rem">${cz(e.data.date)}</b><span>${esc(e.data.title)}${e.data.place ? ', ' + esc(e.data.place) : ''}</span></div>`).join('')}</div>` : ''}</div>`;
}
function pZasahy() {
  const all = col('zasahy').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const years = [...new Set(all.map((x) => (x.data.date || '').slice(0, 4)))].filter(Boolean);
  const n = (c) => (c === 1 ? '1 výjezd' : c >= 2 && c <= 4 ? c + ' výjezdy' : c + ' výjezdů');
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Výjezdy jednotky</h1>${manage('zasahy')}
${years.length ? years.map((y) => { const list = all.filter((x) => (x.data.date || '').startsWith(y)); return `<section class="stack" style="gap:8px"><h2 class="sec">${y} <span class="kick" style="font-size:1.125rem">${n(list.length)}</span></h2>${list.map((x) => `<div class="hist"><b style="font-size:1.375rem">${cz(x.data.date)}</b><span><b>${esc(x.data.kind)}</b>${x.data.place ? ' – ' + esc(x.data.place) : ''}${x.data.text ? '<br>' + esc(x.data.text) : ''}</span></div>`).join('')}</section>`; }).join('') : '<p>Zatím tu nejsou žádné záznamy.</p>'}</div>`;
}
function pNabor() {
  const phones = col('kontakty').filter((x) => x.data.phone);
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Přidej se k nám</h1>${manageSet()}<div class="prose">${esc(S('nabor_text'))}</div>
<div class="row"><div class="card red"><h3 class="sub">Děti a mládež</h3><span>${esc(S('nabor_mladi'))}</span></div><div class="card red"><h3 class="sub">Dospělí</h3><span>${esc(S('nabor_dospeli'))}</span></div></div>
<div class="card" style="max-width:640px"><h3 class="sub" style="font-size:1.625rem">Ozvi se nám</h3><a href="mailto:${esc(S('kontakt_email'))}"><b>${esc(S('kontakt_email'))}</b></a>${phones.map((x) => `<span>${esc(x.data.role)} ${esc(x.data.name)}: ${tel(x.data.phone)}</span>`).join('')}</div>
<h2 class="sec">Dokumenty ke stažení</h2>${manage('docs')}
${col('docs').length ? `<div class="row">${col('docs').map((x) => `<a class="lnk" href="${safe(x.data.file)}" target="_blank" rel="noopener"><span>${esc(x.data.title)} ↓</span>${x.data.note ? `<b style="font-weight:400">${esc(x.data.note)}</b>` : ''}</a>`).join('')}</div>` : '<p>Zatím tu nejsou žádné dokumenty.</p>'}</div>`;
}
const grpOf = (d) => d.group?.trim() || (/starosta|jednatel|předsed/i.test(d.role) ? 'Vedení sboru' : /člen výboru/i.test(d.role) ? 'Členové výboru' : /revizor/i.test(d.role) ? 'Revizní komise' : 'Funkcionáři');
const cnt = (n) => (n === 1 ? '1 člen' : n >= 2 && n <= 4 ? n + ' členové' : n + ' členů');
function vyborHtml() {
  const g = new Map();
  col('vybor').forEach((x) => { const k = grpOf(x.data); if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
  return [...g.entries()].map(([k, l], i) => `<details class="acc" ${i === 0 ? 'open' : ''}><summary><span>${esc(k)}</span><small>${cnt(l.length)}</small></summary><div class="row">${l.map((x) => `<div class="card" style="flex:1 1 260px"><span class="kick">${esc(x.data.role)}</span><b>${esc(x.data.name)}</b></div>`).join('')}</div></details>`).join('');
}
function akceLink(x) {
  const d = x.data;
  let id = d.post && DB.items.find((p) => String(p.id) === String(d.post) && p.collection === 'posts' && (isAdmin() || p.data.status !== 'draft'))?.id;
  if (!id) { const k = plain(String(d.text).replace(/\s*\(.*?\)/g, '').trim()); if (k) { const m = postsSorted().filter((p) => plain(p.data.title + ' ' + p.data.text).includes(k)); if (m.length) id = m[0].id; } }
  return id ? `<a href="#/aktuality/${id}">${esc(d.text)}</a>` : esc(d.text);
}
const timeline = () => `<ol class="tl">${col('historie').map((x) => `<li><span class="tl-y">${esc(x.data.year)}</span><div class="tl-b"><span>${esc(x.data.text)}</span>${x.data.image ? `<img data-lb="${safe(x.data.image)}" tabindex="0" src="${safe(x.data.image)}" alt="${esc(x.data.year)}" loading="lazy">` : ''}</div></li>`).join('')}</ol>`;
function pSbor() {
  const sec = (t, x) => `<div class="card red"><h3 class="sub">${t}</h3><span>${x}</span></div>`;
  const jed = col('jednotka');
  return `<div class="wrap pad stack"><h1 class="big">O sboru</h1>${manageSet()}
<div class="row">${sec('Jednotka', `${esc(S('sbor_jednotka'))}${jed.length ? `<br><br>Složení: ${jed.map((j) => `${esc(j.data.role)} ${esc(j.data.name)}`).join(', ')}.` : ''}`)}${sec('Mladí hasiči', esc(S('sbor_mladi')))}${sec('Dospělí', esc(S('sbor_dospeli')))}${sec('Pohár starosty', esc(S('sbor_pohar')))}</div>
<div class="row" style="align-items:flex-start">${S('home_banner_image') ? `<img src="${safe(S('home_banner_image'))}" alt="Mladí hasiči" style="max-width:100%;height:auto;max-height:420px;object-fit:contain">` : ''}<div class="stack" style="flex:1 1 320px;gap:12px"><h2 class="sec">Naši mladí hasiči</h2><div class="prose">${esc(S('sbor_mladi_text'))}</div></div></div>
<h2 class="sec">Výkonný výbor</h2>${manage('vybor')}<div class="stack" style="gap:12px">${vyborHtml()}</div>
<h2 class="sec">Členská základna</h2><div class="prose">${esc(S('clenska_zakladna'))}</div>
<h2 class="sec">Akce v průběhu roku</h2>${manage('akce')}<ul class="akce">${col('akce').map((x) => `<li>${akceLink(x)}</li>`).join('')}</ul>
<h2 class="sec">Časová osa sboru</h2>${manage('historie')}${timeline()}</div>`;
}
function pDotace() {
  const all = col('dotace').sort((a, b) => String(b.data.year).localeCompare(String(a.data.year)) || a.sort - b.sort);
  const years = [...new Set(all.map((x) => x.data.year))];
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Dotace a podpora</h1>${manageSet()}<div class="prose">${esc(S('dotace_intro'))}</div>${manage('dotace')}
${years.length ? years.map((y) => `<section class="stack" style="gap:12px"><h2 class="sec">${esc(y)}</h2><div class="row">${all.filter((x) => x.data.year === y).map((x) => `<div class="card red"><span class="kick">${esc(x.data.provider)}</span><h3 class="sub" style="font-size:1.625rem">${esc(x.data.title)}</h3>${x.data.amount ? `<b style="font-size:1.375rem">${esc(x.data.amount)}</b>` : ''}${x.data.text ? `<span style="white-space:pre-line">${esc(x.data.text)}</span>` : ''}${x.data.url ? `<a href="${safe(x.data.url)}" target="_blank" rel="noopener">Více informací</a>` : ''}</div>`).join('')}</div></section>`).join('') : '<p>Zatím tu nejsou žádné záznamy.</p>'}</div>`;
}
function pPrevence() {
  const num = [['150', 'Hasiči'], ['155', 'Záchranná služba'], ['158', 'Policie'], ['112', 'Jednotné tísňové číslo']];
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Prevence a rady</h1>${manageSet()}<div class="prose">${esc(S('prevence_intro'))}</div>
<div class="card red" style="flex:none"><h2 class="sub">Tísňová čísla</h2><div class="row">${num.map(([n, l]) => `<a class="num" href="tel:${n}"><b>${n}</b><span>${l}</span></a>`).join('')}</div></div>
${manage('prevence')}<div class="row">${col('prevence').map((x) => `<div class="card" style="flex:1 1 360px"><h3 class="sub" style="font-size:1.625rem">${esc(x.data.title)}</h3><span style="white-space:pre-line">${esc(x.data.text)}</span></div>`).join('')}</div></div>`;
}
const vybaveniHtml = () => {
  const v = col('vybaveni'); const g = new Map();
  v.forEach((x) => { const k = x.data.category || 'Ostatní'; if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
  return [...g.entries()].map(([k, l]) => `<div class="card" style="flex:1 1 320px"><span class="kick">${esc(k)}</span><ul style="margin:0;padding-left:18px">${l.map((x) => `<li><b>${esc(x.data.title)}</b>${x.data.text ? ' – ' + esc(x.data.text) : ''}</li>`).join('')}</ul></div>`).join('');
};
const cviceniHtml = () => col('cviceni').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || '')).map((x) => `<div class="hist"><b style="font-size:1.375rem">${cz(x.data.date)}</b><span><b>${esc(x.data.title)}</b>${x.data.text ? '<br>' + esc(x.data.text) : ''}</span></div>`).join('');
function pTech() {
  const v = col('vozidla'), h = col('vozidla_historie');
  return `<div class="wrap pad stack"><h1 class="big">Technika</h1><p style="margin:0;max-width:700px">${esc(S('technika_intro'))}</p>${manage('vozidla')}${manage('vozidla_historie')}
<div class="row" style="align-items:flex-start">${v.map((x) => `<div class="card red" style="flex:1 1 440px"><span class="kick">${esc(x.data.kicker)}</span><h2 class="sub">${esc(x.data.title)}</h2><span>${esc(x.data.subtitle)}</span><div>${lines(x.data.specs).map((l) => { const [a, ...b] = l.split('|'); return `<div class="spec"><b>${esc(a.trim())}</b><span>${esc(b.join('|').trim())}</span></div>`; }).join('')}</div></div>`).join('')}</div>
<h2 class="sec">Vozidla v historii sboru</h2><ul>${h.map((x) => `<li>${esc(x.data.text)}</li>`).join('')}</ul>
${col('vybaveni').length || isAdmin() ? `<h2 class="sec">Vybavení jednotky</h2>${manage('vybaveni')}<div class="row" style="align-items:flex-start">${vybaveniHtml()}</div>` : ''}
${col('cviceni').length || isAdmin() ? `<h2 class="sec">Cvičení jednotky</h2>${manage('cviceni')}<div>${cviceniHtml()}</div>` : ''}</div>`;
}
function pFoto() {
  return `<div class="wrap pad stack"><h1 class="big">Fotogalerie</h1><p style="margin:0;max-width:700px">${esc(S('foto_intro'))}</p>
<h2 class="sec">Plakáty akcí</h2>${manage('posters')}<div class="row" style="align-items:flex-start">${col('posters').map((x) => `<div class="card"><img data-lb="${safe(x.data.image)}" tabindex="0" src="${safe(thumb(x.data.image))}" data-full="${safe(x.data.image)}" decoding="async" alt="${esc(x.data.title)}" style="width:100%;height:auto;cursor:zoom-in" loading="lazy"><b>${esc(x.data.title)}</b></div>`).join('')}</div>
<h2 class="sec">Fotoalba</h2>${manage('albums')}<div class="row">${col('albums').map((x) => `<a class="lnk" href="${safe(x.data.url)}" target="_blank" rel="noopener"><b>${esc(x.data.date)}</b><span>${esc(x.data.title)}</span></a>`).join('')}</div></div>`;
}
function table(d) {
  const head = cells(d.columns), rows = lines(d.rows).map(cells);
  const pohar = d.kind === 'pohar';
  const al = (i) => (pohar && i >= 2 ? 'r' : '');
  return `<div class="tbl ${pohar ? '' : 'red'}"><table><thead><tr>${head.map((c, i) => `<th class="${al(i)}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, i) => `<td class="${al(i)}">${esc(r[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function pSoutez() {
  const all = col('vysledky').map((x) => x.data);
  const grp = (kind) => { const m = new Map(); all.filter((d) => d.kind === kind).forEach((d) => { if (!m.has(d.year)) m.set(d.year, []); m.get(d.year).push(d); }); return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])); };
  const blk = (kind, title) => `<h2 class="sec" style="color:var(--red-t);margin-top:16px">${title}</h2>` + grp(kind).map(([y, ds]) => `<section class="stack" style="gap:16px"><h3 class="sub" style="font-size:2.25rem">${kind === 'pohar' ? 'Pohár starosty obce' : 'Mladí hasiči'} ${esc(y)}</h3>${ds.map((d) => `<div class="stack" style="gap:8px">${kind === 'pohar' ? `<div class="kick">${esc(d.category)}</div>` : ''}${table(d)}</div>`).join('')}</section>`).join('');
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Naše soutěž</h1><div style="max-width:760px">${esc(S('soutez_intro'))}</div>${manage('vysledky')}${blk('pohar', 'O pohár starosty obce')}${blk('mladi', 'Mladí hasiči – výsledky soutěží')}</div>`;
}
function pPartners() {
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Partneři</h1>${manage('partners')}<div class="stack" style="max-width:900px">${col('partners').map((x) => `<div class="card">${x.data.logo ? `<img class="logo" src="${safe(x.data.logo)}" alt="">` : ''}<h3 class="sub">${esc(x.data.title)}</h3><div class="prose" style="font-size:1.0625rem">${esc(x.data.text)}</div></div>`).join('')}</div></div>`;
}
function pSponsors() {
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Sponzoři</h1>${manage('sponsors')}<div class="row">${col('sponsors').map((x) => `<div class="card red" style="flex:1 1 260px">${x.data.logo ? `<img class="logo" src="${safe(x.data.logo)}" alt="">` : ''}<b>${esc(x.data.name)}</b>${x.data.url ? `<a href="${safe(x.data.url)}" target="_blank" rel="noopener">${esc(String(x.data.url).replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>` : ''}</div>`).join('')}</div></div>`;
}
function pLinks() {
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Odkazy</h1>${manage('links')}<div class="row">${col('links').map((x) => `<a class="lnk" href="${safe(x.data.url)}" target="_blank" rel="noopener"><span>${esc(x.data.title)} ↗</span></a>`).join('')}</div></div>`;
}
function pContact() {
  return `<div class="wrap pad stack" style="gap:32px"><h1 class="big">Kontakty</h1>${manage('kontakty')}${manageSet()}
<div class="row">${col('kontakty').map((x) => `<div class="card red" style="flex:1 1 260px"><span class="kick">${esc(x.data.role)}</span><b>${esc(x.data.name)}</b>${tel(x.data.phone)}</div>`).join('')}
<div class="card red" style="flex:1 1 260px"><span class="kick">Adresa sboru</span><span>${esc(S('kontakt_adresa'))}</span></div>
<div class="card red" style="flex:1 1 260px"><span class="kick">IČO a právní forma</span><span>${esc(S('kontakt_ico'))}</span></div>
${S('kontakt_ucet') ? `<div class="card red" style="flex:1 1 260px"><span class="kick">Číslo účtu</span><b>${esc(S('kontakt_ucet'))}</b></div>` : ''}
<div class="card red" style="flex:1 1 260px"><span class="kick">E-mail sboru</span><a href="mailto:${esc(S('kontakt_email'))}"><b>${esc(S('kontakt_email'))}</b></a></div></div>
<h2 class="sec">Obec Krásná</h2>${manage('obec')}<div class="row">${col('obec').map((x) => `<div class="card" style="flex:1 1 320px"><h3 class="sub" style="font-size:1.625rem">${esc(x.data.title)}</h3><span>${esc(x.data.text)}</span></div>`).join('')}</div>
<div class="card" style="max-width:640px"><h3 class="sub" style="font-size:1.625rem">Obecní úřad</h3><span>${esc(S('ou_adresa'))}<br>${esc(S('ou_hodiny'))}<br>E-mail: <a href="mailto:${esc(S('ou_email'))}">${esc(S('ou_email'))}</a></span><span>${lines(String(S('ou_tel')).replace(/,\s*/g, '\n')).map(tel).join(' a ')}</span><a href="${safe(S('ou_web'))}" target="_blank" rel="noopener">${esc(String(S('ou_web')).replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></div></div>`;
}

/* ---------- administrace ---------- */
function loginView() {
  if (DEMO) return `<div class="wrap pad stack"><h1 class="big">Správa webu</h1><div class="msg">Web běží v ukázkovém režimu. Pro přihlášení vyplňte <code>js/config.js</code> údaji ze Supabase (postup je v souboru README.md).</div></div>`;
  return `<div class="wrap pad stack" style="max-width:520px"><h1 class="big" style="font-size:3.5rem">Přihlášení</h1><form id="lf" class="stack" style="gap:16px"><div class="fld"><label for="em">E-mail</label><input id="em" type="email" required autocomplete="username"></div><div class="fld"><label for="pw">Heslo</label><input id="pw" type="password" required autocomplete="current-password"></div><div id="lerr"></div><button class="btn primary" type="submit">Přihlásit se</button></form></div>`;
}
function adminHome() {
  return `<div class="wrap pad stack"><h1 class="big">Správa obsahu</h1><p style="margin:0;max-width:700px">Vyberte, co chcete upravit. Změny se na webu objeví hned po uložení.</p>
<div class="row"><a class="card" style="text-decoration:none;color:inherit" href="#/admin/historie"><h3 class="sub" style="font-size:1.625rem">Historie změn</h3><span>Kdo a kdy co upravil, s možností vrátit zpět</span></a><a class="card" style="text-decoration:none;color:inherit" href="#/admin/spravci"><h3 class="sub" style="font-size:1.625rem">Správci a heslo</h3><span>Přidání dalších správců, změna hesla</span></a><a class="card" style="text-decoration:none;color:inherit" href="#/admin/zalohy"><h3 class="sub" style="font-size:1.625rem">Automatické zálohy</h3><span>Každé pondělí v noci, jde z nich vrátit smazané</span></a><button type="button" class="card" data-backup><h3 class="sub" style="font-size:1.625rem">Stáhnout zálohu</h3><span>Texty a údaje webu do jednoho souboru, bez fotek</span></button></div>
<h2 class="sub">Obsah webu</h2><div class="row"><a class="card red" style="text-decoration:none;color:inherit" href="#/admin/settings"><h3 class="sub" style="font-size:1.625rem">Texty webu</h3><span>Úvod, o sboru, kontakty, patička</span></a>${Object.entries(COLS).map(([k, c]) => `<a class="card" style="text-decoration:none;color:inherit" href="#/admin/${k}"><h3 class="sub" style="font-size:1.625rem">${c.label}</h3><span>${col(k).length} položek</span></a>`).join('')}</div></div>`;
}
function adminList(c) {
  const cfg = COLS[c];
  let items = col(c);
  if (cfg.byDate) items = [...items].sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  return `<div class="wrap pad stack"><div><a class="btn" href="#/admin">Zpět na přehled</a></div><h1 class="big" style="font-size:3.5rem">${cfg.label}</h1><div><button class="btn primary" data-new="${c}">+ Přidat ${cfg.one}</button></div>
<div class="list">${items.map((x, i) => `<div class="it"><div class="nm"><b>${esc(cfg.name(x.data))}</b>${cfg.sub ? `<small>${esc(cfg.sub(x.data))}</small>` : ''}</div><div class="ctl" style="margin:0">${cfg.byDate ? '' : `<button class="btn sm" data-mv="${x.id}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Posunout nahoru">↑</button><button class="btn sm" data-mv="${x.id}:1" ${i === items.length - 1 ? 'disabled' : ''} aria-label="Posunout dolů">↓</button>`}<button class="btn sm" data-edit="${c}:${x.id}">Upravit</button><button class="btn sm danger" data-del="${x.id}">Smazat</button></div></div>`).join('')}</div></div>`;
}
function adminSettings() {
  return `<div class="wrap pad stack" style="max-width:820px"><div><a class="btn" href="#/admin">Zpět na přehled</a></div><h1 class="big" style="font-size:3.5rem">Texty webu</h1><form id="sf" class="stack" style="gap:16px">${SETTINGS.map(([g, ks]) => `<h2 class="sub" style="margin-top:16px">${g}</h2>${ks.map(([k, l, t]) => t === 'img' ? `<div class="fld"><label>${l}</label><div class="thumbs" data-img="${k}">${S(k) ? `<div><img src="${safe(S(k))}" alt=""></div>` : ''}</div><input type="file" accept="image/*" data-up="${k}"><input type="hidden" name="${k}" value="${esc(S(k))}"></div>` : `<div class="fld"><label for="s_${k}">${l}</label>${t ? `<textarea id="s_${k}" name="${k}">${esc(S(k))}</textarea>` : `<input id="s_${k}" name="${k}" value="${esc(S(k))}">`}</div>`).join('')}`).join('')}<div id="serr"></div><div><button class="btn primary" type="submit">Uložit</button></div></form></div>`;
}

/* ---- formulář položky ---- */
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 400000) return file;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86));
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}
async function upload(file) {
  const f = await shrink(file);
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${f.name.normalize('NFD').replace(/[^\w.-]+/g, '_')}`;
  const { error } = await sb.storage.from(BUCKET).upload(name, f, { contentType: f.type, upsert: false });
  if (error) throw new Error(error.message);
  if (/^image\/(jpeg|png|webp)$/.test(f.type)) { try { await sb.storage.from(BUCKET).upload('mini/' + miniName(name), await miniBlob(f), { contentType: 'image/jpeg', upsert: true }); } catch { /* náhled není nutný */ } }
  return sb.storage.from(BUCKET).getPublicUrl(name).data.publicUrl;
}
async function miniBlob(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 720 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.78));
}
function openForm(c, id) {
  const cfg = COLS[c];
  const cur = id ? JSON.parse(JSON.stringify(DB.items.find((x) => String(x.id) === String(id)).data)) : {};
  cfg.f.forEach((f) => { if (cur[f.k] == null) cur[f.k] = f.t === 'images' ? [] : f.t === 'videos' ? [] : f.t === 'date' ? today() : (f.t === 'select' ? f.o[0][0] : ''); });
  const dlg = $('#dlg');
  const draw = () => {
    dlg.innerHTML = `<form class="dlg" id="ff"><h2 class="sub">${id ? 'Upravit' : 'Přidat'}: ${esc(cfg.label)}</h2>${cfg.f.map((f) => {
      const v = cur[f.k], nm = `f_${f.k}`, h = f.h ? `<div class="hint">${esc(f.h)}</div>` : '';
      if (f.t === 'textarea') return `<div class="fld"><label for="${nm}">${f.l}</label><textarea id="${nm}" data-k="${f.k}" style="min-height:${f.k === 'text' ? 220 : 120}px">${esc(v)}</textarea>${h}</div>`;
      if (f.t === 'select') return `<div class="fld"><label for="${nm}">${f.l}</label><select id="${nm}" data-k="${f.k}">${f.o.map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${b}</option>`).join('')}</select></div>`;
      if (f.t === 'post') return `<div class="fld"><label for="${nm}">${f.l}</label><select id="${nm}" data-k="${f.k}"><option value="">(automaticky podle názvu akce)</option>${[...DB.items.filter((p) => p.collection === 'posts')].sort((a, b) => (b.data.date || '').localeCompare(a.data.date || '')).map((p) => `<option value="${p.id}" ${String(p.id) === String(v) ? 'selected' : ''}>${esc(cz(p.data.date) + ' – ' + p.data.title)}</option>`).join('')}</select>${h}</div>`;
      if (f.t === 'file') return `<div class="fld"><label>${f.l}</label>${v ? `<div><a href="${safe(v)}" target="_blank" rel="noopener">Nahraný soubor</a> <button type="button" class="btn sm danger" data-rm="${f.k}:0">Odebrat</button></div>` : ''}<input type="file" data-up="${f.k}">${h}</div>`;
      if (f.t === 'image') return `<div class="fld"><label>${f.l}</label><div class="thumbs">${v ? `<div><img src="${safe(v)}" alt=""><button type="button" data-rm="${f.k}:0" aria-label="Odebrat">×</button></div>` : ''}</div><input type="file" accept="image/*" data-up="${f.k}"></div>`;
      if (f.t === 'images') return `<div class="fld"><label>${f.l}</label><div class="thumbs">${v.map((u, i) => `<div><img src="${safe(u)}" alt=""><button type="button" data-rm="${f.k}:${i}" aria-label="Odebrat">×</button></div>`).join('')}</div><input type="file" accept="image/*" multiple data-up="${f.k}">${h}</div>`;
      if (f.t === 'videos') return `<div class="fld"><label for="${nm}">${f.l}</label><textarea id="${nm}" data-k="${f.k}" data-vid="1">${esc(v.map((x) => `${x.t} | ${x.u}`).join('\n'))}</textarea>${h}</div>`;
      return `<div class="fld"><label for="${nm}">${f.l}</label><input id="${nm}" data-k="${f.k}" type="${f.t === 'date' ? 'date' : f.t === 'url' ? 'url' : 'text'}" value="${esc(v)}">${h}</div>`;
    }).join('')}<div id="ferr"></div><div class="ctl"><button class="btn primary" type="submit">Uložit</button><button class="btn" type="button" id="fc">Zrušit</button></div></form>`;
    $('#fc').onclick = () => dlg.close();
    dlg.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { collect(); const [k, i] = b.dataset.rm.split(':'); if (Array.isArray(cur[k])) cur[k].splice(+i, 1); else cur[k] = ''; draw(); }));
    dlg.querySelectorAll('[data-up]').forEach((inp) => (inp.onchange = async () => {
      collect(); $('#ferr').innerHTML = '<div class="msg">Nahrávám obrázky…</div>';
      try { for (const file of inp.files) { const u = await upload(file); const k = inp.dataset.up; if (Array.isArray(cur[k])) cur[k].push(u); else cur[k] = u; } draw(); } catch (e) { $('#ferr').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; }
    }));
    $('#ff').onsubmit = async (e) => {
      e.preventDefault(); collect();
      try {
        if (id) { const { error } = await sb.from('items').update({ data: cur }).eq('id', id); if (error) throw error; }
        else { const mx = Math.max(-1, ...col(c).map((x) => x.sort)); const { error } = await sb.from('items').insert({ collection: c, sort: mx + 1, data: cur }); if (error) throw error; }
        dlg.close(); await refresh();
      } catch (er) { $('#ferr').innerHTML = `<div class="msg err">Uložení se nepovedlo: ${esc(er.message)}</div>`; }
    };
  };
  const collect = () => dlg.querySelectorAll('[data-k]').forEach((el) => {
    if (el.dataset.vid) cur[el.dataset.k] = lines(el.value).map((l) => { const i = l.indexOf('|'); return i < 0 ? { t: 'Video', u: l } : { t: l.slice(0, i).trim(), u: l.slice(i + 1).trim() }; });
    else cur[el.dataset.k] = el.value;
  });
  draw(); dlg.showModal();
}
async function refresh() { await load(); render(); }
async function move(id, dir) {
  const it = DB.items.find((x) => String(x.id) === String(id));
  const list = col(it.collection); const i = list.findIndex((x) => x.id === it.id); const o = list[i + dir]; if (!o) return;
  const a = it.sort, b = o.sort;
  await sb.from('items').update({ sort: b }).eq('id', it.id); await sb.from('items').update({ sort: a }).eq('id', o.id);
  await refresh();
}
async function del(id) {
  const it = DB.items.find((x) => String(x.id) === String(id));
  if (!confirm(`Opravdu smazat „${COLS[it.collection].name(it.data)}“? Nejde to vrátit.`)) return;
  const { error } = await sb.from('items').delete().eq('id', id);
  if (error) { alert('Smazání se nepovedlo: ' + error.message); return; }
  if (location.hash.startsWith('#/aktuality/')) location.hash = '#/aktuality'; await refresh();
}

/* ---------- zvětšení fotek ---------- */
function openLb(list, i) {
  const d = $('#lb'); let k = i; const n = list.length;
  const draw = () => {
    d.innerHTML = `<button class="lbx" id="lbx" aria-label="Zavřít">×</button>${n > 1 ? '<button class="lbp" id="lbp" aria-label="Předchozí">‹</button><button class="lbn" id="lbn" aria-label="Další">›</button>' : ''}<img src="${esc(list[k])}" alt="">`;
    $('#lbx').onclick = () => d.close();
    if (n > 1) { $('#lbp').onclick = () => { k = (k - 1 + n) % n; draw(); }; $('#lbn').onclick = () => { k = (k + 1) % n; draw(); }; }
    $('#lbx').focus();
  };
  d.onkeydown = (e) => { if (n > 1 && e.key === 'ArrowLeft') { k = (k - 1 + n) % n; draw(); } if (n > 1 && e.key === 'ArrowRight') { k = (k + 1) % n; draw(); } };
  d.onclick = (e) => { if (e.target === d) d.close(); };
  draw(); d.showModal();
}

/* ---------- záloha, historie změn, správci ---------- */
async function backup() {
  const a = await sb.from('items').select('*').order('id'); const b = await sb.from('settings').select('*');
  if (a.error || b.error) { alert('Záloha se nepovedla: ' + (a.error || b.error).message); return; }
  ulozJson({ vytvoreno: new Date().toISOString(), verze: 1, items: a.data, settings: b.data }, today());
}
function ulozJson(obj, den) {
  const u = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' })); const l = document.createElement('a');
  l.href = u; l.download = `zaloha-sdh-krasna-${den}.json`; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
}
async function loadZal(msg = '') {
  const box = $('#zal'); if (!box) return;
  $('#zalm').innerHTML = msg;
  const err = (t) => { $('#zalm').innerHTML = `<div class="msg err">${esc(t)}</div>`; };
  const { data, error } = await sb.from('zalohy').select('id,created_at,velikost').order('created_at', { ascending: false });
  if (error) { box.innerHTML = ''; err('Zálohy se nepodařilo načíst: ' + error.message); return; }
  const den = (z) => new Date(z.created_at).toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' });
  box.innerHTML = data.length ? data.map((z) => `<div class="it"><div class="nm"><b>${den(z)}</b><small>${Math.max(1, Math.round(z.velikost / 1024))} kB</small></div><div class="ctl" style="margin:0"><button class="btn sm primary" data-zv="${z.id}">Vrátit smazané</button><button class="btn sm" data-zd="${z.id}">Stáhnout</button></div></div>`).join('') : '<p>První záloha se udělá v pondělí v noci.</p>';
  const nacti = async (id) => { const r = await sb.from('zalohy').select('data,created_at').eq('id', Number(id)); if (r.error || !r.data?.[0]) throw new Error(r.error?.message || 'záloha nenalezena'); return r.data[0]; };
  box.querySelectorAll('[data-zd]').forEach((b) => (b.onclick = async () => { try { const z = await nacti(b.dataset.zd); ulozJson(z.data, String(z.created_at).slice(0, 10)); } catch (e) { err('Zálohu se nepodařilo stáhnout: ' + e.message); } }));
  box.querySelectorAll('[data-zv]').forEach((b) => (b.onclick = async () => { try { vratitSmazane(Number(b.dataset.zv), await nacti(b.dataset.zv), den); } catch (e) { err('Zálohu se nepodařilo načíst: ' + e.message); } }));
}
async function vratitSmazane(id, z, den) {
  const ted = await sb.from('items').select('id'); if (ted.error) throw new Error(ted.error.message);
  const mam = new Set(ted.data.map((x) => x.id)); const chybi = z.data.items.filter((x) => !mam.has(x.id));
  const sk = [...new Set(chybi.map((x) => x.collection))]; const d = $('#dlg');
  const nazev = (x) => { let n = ''; try { n = COLS[x.collection]?.name(x.data); } catch { /* nic */ } return n || x.data.title || x.data.name || x.data.text || 'položka ' + x.id; };
  d.innerHTML = `<form class="dlg" id="zf"><h2 class="sub">Vrátit smazané</h2><p style="margin:0">Záloha: ${den(z)}. ${chybi.length ? 'Zaškrtněte, co chcete vrátit. Co na webu je, to se nezmění.' : 'Nic nechybí, na webu je všechno z téhle zálohy.'}</p>
${sk.map((k) => `<fieldset class="zfs"><legend>${esc(COLS[k]?.label || k)}</legend>${chybi.filter((x) => x.collection === k).map((x) => `<label><input type="checkbox" name="i" value="${x.id}"><span>${esc(String(nazev(x)).slice(0, 120))}</span></label>`).join('')}</fieldset>`).join('')}
<div id="zferr" role="alert"></div><div class="ctl">${chybi.length ? '<button class="btn primary" type="submit">Vrátit vybrané</button>' : ''}<button class="btn" type="button" id="zfc">Zavřít</button></div></form>`;
  $('#zfc').onclick = () => d.close();
  $('#zf').onsubmit = async (e) => {
    e.preventDefault(); const ids = [...d.querySelectorAll('[name=i]:checked')].map((x) => Number(x.value));
    const bad = (t) => { $('#zferr').innerHTML = `<div class="msg err">${esc(t)}</div>`; };
    if (!ids.length) { bad('Nejdřív něco zaškrtněte.'); return; }
    const r = await sb.rpc('zaloha_vrat', { p_zaloha: id, p_ids: ids });
    if (r.error) { bad('Vrácení se nepovedlo: ' + r.error.message); return; }
    d.close(); await load(); loadZal(`<div class="msg">Hotovo, počet vrácených položek: ${r.data}.</div>`);
  };
  d.showModal();
}
async function loadHist() {
  const box = $('#hist'); if (!box) return;
  const { data, error } = await sb.from('changes').select('*').order('at', { ascending: false }).limit(100);
  if (error) { box.innerHTML = `<div class="msg err">Historii se nepodařilo načíst: ${esc(error.message)}. Je v databázi spuštěný soubor supabase/historie.sql?</div>`; return; }
  const act = { insert: 'Přidáno', update: 'Upraveno', delete: 'Smazáno' };
  const what = (c) => { if (c.tbl === 'settings') return c.ref === 'texty' ? 'úprava textů na stránce' : 'nastavení ' + c.ref; const k = (c.after || c.before).collection; return (COLS[k]?.label || k) + ': ' + (c.title || ''); };
  box.innerHTML = data.length ? data.map((c) => `<div class="it"><div class="nm"><b>${act[c.action]} – ${esc(what(c))}</b><small>${new Date(c.at).toLocaleString('cs-CZ')} · ${esc(c.user_email)}</small></div><button class="btn sm" data-rv="${c.id}">${c.action === 'insert' ? 'Smazat' : 'Vrátit zpět'}</button></div>`).join('') : '<p>Zatím žádné změny.</p>';
  box.querySelectorAll('[data-rv]').forEach((b) => (b.onclick = () => revert(data.find((x) => String(x.id) === b.dataset.rv))));
}
async function revert(c) {
  if (!confirm(c.action === 'insert' ? 'Smazat tuto přidanou položku?' : 'Vrátit tuto změnu zpět?')) return;
  let error;
  if (c.tbl === 'settings') {
    ({ error } = c.action === 'insert' ? await sb.from('settings').delete().eq('key', c.after.key) : await sb.from('settings').upsert({ key: c.before.key, value: c.before.value }));
  } else if (c.action === 'insert') {
    ({ error } = await sb.from('items').delete().eq('id', c.after.id));
  } else if (c.action === 'update') {
    const r = await sb.from('items').update({ data: c.before.data, sort: c.before.sort }).eq('id', c.before.id).select('id');
    error = r.error || (r.data.length ? null : { message: 'Položka už neexistuje.' });
  } else {
    ({ error } = await sb.from('items').insert({ collection: c.before.collection, sort: c.before.sort, data: c.before.data }));
  }
  if (error) { alert('Vrácení se nepovedlo: ' + error.message); return; }
  await refresh();
}
async function spravciCall(body) {
  const { data, error } = await sb.functions.invoke('spravci', { body });
  if (error) { let m = error.message; try { const j = await error.context.json(); if (j?.error) m = j.error; } catch { /* nic */ } throw new Error(m); }
  if (data?.error) throw new Error(data.error);
  return data;
}
async function loadSpravci() {
  const box = $('#sprbox'); if (!box) return;
  const when = (d) => (d ? new Date(d).toLocaleDateString('cs-CZ') : 'ještě se nepřihlásil');
  const draw = (users, me, msg = '') => {
    box.innerHTML = `${msg}<h2 class="sub">Správci</h2><div class="list">${users.map((u) => `<div class="it"><div class="nm"><b>${esc(u.email)}${u.id === me ? ' (vy)' : ''}</b><small>poslední přihlášení: ${when(u.last_sign_in_at)}</small></div>${u.id === me ? '' : `<button class="btn sm danger" data-rmu="${u.id}">Odebrat</button>`}</div>`).join('')}</div>
<h2 class="sub" style="margin-top:16px">Přidat správce</h2><form id="uf" class="stack" style="gap:12px"><div class="fld"><label for="ue">E-mail</label><input id="ue" type="email" required autocomplete="off"></div><div class="fld"><label for="up">Počáteční heslo (aspoň 8 znaků)</label><input id="up" type="text" minlength="8" required autocomplete="off"><div class="hint">Heslo předejte novému správci. Po přihlášení si ho může změnit.</div></div><div><button class="btn primary" type="submit">Přidat správce</button></div></form>
<h2 class="sub" style="margin-top:16px">Můj účet</h2><form id="pf" class="stack" style="gap:12px"><div class="fld"><label for="np">Nové heslo (aspoň 8 znaků)</label><input id="np" type="password" minlength="8" required autocomplete="new-password"></div><div><button class="btn" type="submit">Změnit heslo</button></div></form>`;
    const fail = (e) => draw(users, me, `<div class="msg err">${esc(e.message)}</div>`);
    box.querySelectorAll('[data-rmu]').forEach((b) => (b.onclick = async () => {
      const u = users.find((x) => x.id === b.dataset.rmu);
      if (!confirm(`Odebrat správce ${u.email}? Už se nebude moci přihlásit.`)) return;
      try { const r = await spravciCall({ action: 'delete', id: u.id }); draw(r.users, me, '<div class="msg">Správce odebrán.</div>'); } catch (e) { fail(e); }
    }));
    $('#uf').onsubmit = async (e) => { e.preventDefault(); try { const r = await spravciCall({ action: 'create', email: $('#ue').value, password: $('#up').value }); draw(r.users, me, '<div class="msg">Správce přidán. Předejte mu e-mail a počáteční heslo.</div>'); } catch (er) { fail(er); } };
    $('#pf').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: $('#np').value }); draw(users, me, error ? `<div class="msg err">Heslo se nepodařilo změnit: ${esc(error.message)}</div>` : '<div class="msg">Heslo změněno.</div>'); };
  };
  try { const r = await spravciCall({ action: 'list' }); draw(r.users, r.me); } catch (e) { box.innerHTML = `<div class="msg err">Seznam správců se nepodařilo načíst: ${esc(e.message)}. Je nasazená funkce „spravci“ (viz README)?</div>`; }
}

/* ---------- vykreslení ---------- */
const state = { year: null };
function render() {
  chrome();
  const r = route(); const app = $('#app');
  const adm = r.parts[0] === 'admin';
  let html;
  try {
    if (adm) {
      if (!isAdmin()) html = loginView();
      else if (!r.parts[1]) html = adminHome();
      else if (r.parts[1] === 'settings') html = adminSettings();
      else if (r.parts[1] === 'historie') html = `<div class="wrap pad stack"><div><a class="btn" href="#/admin">Zpět na přehled</a></div><h1 class="big" style="font-size:3.5rem">Historie změn</h1><p style="margin:0;max-width:700px">Posledních 100 změn. Tlačítkem Vrátit zpět se vrátí původní stav.</p><div class="list" id="hist"><p>Načítám…</p></div></div>`;
      else if (r.parts[1] === 'zalohy') html = `<div class="wrap pad stack"><div><a class="btn" href="#/admin">Zpět na přehled</a></div><h1 class="big" style="font-size:3.5rem">Automatické zálohy</h1><p style="margin:0;max-width:700px">Web se zálohuje sám každé pondělí v noci a drží se posledních 8 záloh. Když někdo něco omylem smaže, dá se to odtud vrátit. Nahrané fotky v záloze nejsou, jen odkazy na ně.</p><div id="zalm" role="status"></div><div class="list" id="zal"><p>Načítám…</p></div></div>`;
      else if (r.parts[1] === 'spravci') html = `<div class="wrap pad stack" style="max-width:820px"><div><a class="btn" href="#/admin">Zpět na přehled</a></div><h1 class="big" style="font-size:3.5rem">Správci a heslo</h1><div id="sprbox"><p>Načítám…</p></div></div>`;
      else if (COLS[r.parts[1]]) html = adminList(r.parts[1]);
      else html = adminHome();
    } else {
      const m = { '/': pHome, '/aktuality': r.parts[1] ? () => pPost(r.parts[1]) : pPosts, '/sbor': pSbor, '/technika': pTech, '/fotogalerie': pFoto, '/soutez': pSoutez, '/partneri': pPartners, '/sponzori': pSponsors, '/odkazy': pLinks, '/kontakty': pContact, '/akce': pEvents, '/dotace': pDotace, '/prevence': pPrevence, '/vyjezdy': pZasahy, '/nabor': pNabor };
      html = (m[r.path] || pHome)();
    }
  } catch (e) { html = `<div class="wrap pad"><div class="msg err">Chyba při zobrazení: ${esc(e.message)}</div></div>`; console.error(e); }
  app.innerHTML = html;
  document.title = r.parts[0] === 'aktuality' && r.parts[1] ? (DB.items.find((x) => String(x.id) === String(r.parts[1]))?.data.title || 'SDH Krásná') + ' – SDH Krásná' : 'SDH Krásná';
  bind();
  Upr.ui(); Upr.apply();
  if (adm && isAdmin()) { if (r.parts[1] === 'historie') loadHist(); if (r.parts[1] === 'zalohy') loadZal(); if (r.parts[1] === 'spravci') loadSpravci(); }
}
function bind() {
  document.querySelectorAll('[data-year]').forEach((b) => (b.onclick = () => { state.year = b.dataset.year; render(); }));
  document.querySelectorAll('[data-new]').forEach((b) => (b.onclick = () => openForm(b.dataset.new)));
  document.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => { const [c, id] = b.dataset.edit.split(':'); openForm(c, id); }));
  document.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => del(b.dataset.del)));
  document.querySelectorAll('[data-mv]').forEach((b) => (b.onclick = () => { const [id, d] = b.dataset.mv.split(':'); move(id, +d); }));
  const q = $('#q');
  if (q) q.oninput = () => { state.q = q.value; $('#plist').innerHTML = postsList(); $('#yrs').hidden = !!state.q.trim(); };
  const lbs = [...document.querySelectorAll('[data-lb]')];
  lbs.forEach((im, i) => { const go = () => openLb(lbs.map((x) => x.dataset.lb), i); im.setAttribute('role', 'button'); im.setAttribute('aria-label', 'Zvětšit fotku' + (im.alt ? ': ' + im.alt : '')); im.onclick = go; im.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
  document.querySelectorAll('.tbl').forEach((t) => { if (t.scrollWidth > t.clientWidth) { t.tabIndex = 0; t.setAttribute('role', 'region'); t.setAttribute('aria-label', 'Tabulka, lze posouvat do stran'); } });
  document.querySelectorAll('[data-backup]').forEach((b) => (b.onclick = backup));
  const lf = $('#lf');
  if (lf) lf.onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.auth.signInWithPassword({ email: $('#em').value, password: $('#pw').value }); if (error) $('#lerr').innerHTML = `<div class="msg err">Přihlášení se nepovedlo: špatný e-mail nebo heslo.</div>`; };
  const sf = $('#sf');
  if (sf) {
    sf.querySelectorAll('[data-up]').forEach((inp) => (inp.onchange = async () => { try { const u = await upload(inp.files[0]); sf.querySelector(`[name="${inp.dataset.up}"]`).value = u; $(`[data-img="${inp.dataset.up}"]`).innerHTML = `<div><img src="${safe(u)}" alt=""></div>`; } catch (e) { $('#serr').innerHTML = `<div class="msg err">${esc(e.message)}</div>`; } }));
    sf.onsubmit = async (e) => {
      e.preventDefault();
      const rows = [...sf.querySelectorAll('[name]')].map((el) => ({ key: el.name, value: el.value }));
      const { error } = await sb.from('settings').upsert(rows);
      $('#serr').innerHTML = error ? `<div class="msg err">Uložení se nepovedlo: ${esc(error.message)}</div>` : `<div class="msg">Uloženo.</div>`;
      if (!error) { rows.forEach((x) => (DB.settings[x.key] = x.value)); chrome(); Upr.apply(); }
    };
  }
}

/* ---------- start ---------- */
/* ---------- velikost písma a ovládání ---------- */
const FS = ['100 %', '115 %', '130 %', '150 %'];
let fs = Math.min(3, Math.max(0, Number(document.documentElement.dataset.fs) || 0));
function setFs(n, say) {
  fs = Math.min(3, Math.max(0, n));
  if (fs) document.documentElement.dataset.fs = fs; else delete document.documentElement.dataset.fs;
  try { localStorage.setItem('fs', fs); } catch { /* soukromý režim */ }
  $('#fsm').setAttribute('aria-disabled', fs === 0); $('#fsp').setAttribute('aria-disabled', fs === 3);
  if (say) $('#fsay').textContent = 'Velikost písma ' + FS[fs];
}
$('#fsm').onclick = () => setFs(fs - 1, true);
$('#fsp').onclick = () => setFs(fs + 1, true);
setFs(fs);
function closeMenus() {
  $('#nav').classList.remove('open'); $('#burger').setAttribute('aria-expanded', 'false');
  $('#moremenu')?.classList.remove('open'); $('#morebtn')?.setAttribute('aria-expanded', 'false');
}
function focusPage() { const h = $('#app h1') || $('#app'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
$('#skip').onclick = () => { focusPage(); $('#app').scrollIntoView(); };
$('#totop').onclick = () => { window.scrollTo(0, 0); focusPage(); };
window.addEventListener('scroll', () => { $('#totop').hidden = window.scrollY < 900; }, { passive: true });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('#moremenu')?.classList.contains('open')) { closeMenus(); $('#morebtn').focus(); }
  else if ($('#nav').classList.contains('open')) { closeMenus(); $('#burger').focus(); }
});
$('#burger').onclick = () => { const n = $('#nav'); const o = n.classList.toggle('open'); $('#burger').setAttribute('aria-expanded', o); };
const track = () => { try { if (!isAdmin()) window.va?.('event', { name: 'Stránka', data: { page: route().h.slice(0, 60) } }); } catch { /* nic */ } };
document.addEventListener('click', () => { $('#moremenu')?.classList.remove('open'); $('#morebtn')?.setAttribute('aria-expanded', 'false'); });
window.addEventListener('hashchange', () => { closeMenus(); render(); window.scrollTo(0, 0); focusPage(); track(); });
Upr.init({ isAdmin, esc, getRaw: () => DB.settings.texty, save: async (m) => { const v = JSON.stringify(m); const { error } = await sb.from('settings').upsert({ key: 'texty', value: v }); if (error) throw error; DB.settings.texty = v; } });
(async () => {
  try {
    if (!DEMO) {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
      sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      session = (await sb.auth.getSession()).data.session;
      sb.auth.onAuthStateChange((_e, s) => { const was = !!session; session = s; if (was !== !!s) { if (s && route().parts[0] === 'admin' && !route().parts[1]) { /* zůstane na přehledu */ } render(); } });
    }
    await load();
    render();
  } catch (e) {
    $('#app').innerHTML = `<div class="wrap pad"><div class="msg err">Web se nepodařilo načíst: ${esc(e.message)}</div></div>`;
  }
})();
