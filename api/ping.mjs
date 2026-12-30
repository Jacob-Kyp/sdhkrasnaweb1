// Denní kontrola databáze (viz "crons" ve vercel.json). Jen čte veřejná data.
// Bezplatná databáze Supabase se při nízkém provozu pozastaví, tohle ji udržuje aktivní.
const URL_ = 'https://icffxrgbbxykjcgnosvj.supabase.co';
const KEY = 'sb_publishable_sEwvd1zuSiYegzfV6ocROQ_-ijlj9NK'; // veřejný klíč, stejný jako v js/config.js

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const out = [];
    for (const q of ['items?select=id&limit=1', 'settings?select=key&limit=1', 'items?select=id&order=id.desc&limit=1']) {
      const r = await fetch(`${URL_}/rest/v1/${q}`, { headers: { apikey: KEY }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      out.push((await r.json()).length);
    }
    res.status(200).json({ ok: true, databaze: out });
  } catch (e) {
    console.error('Databáze neodpovídá:', e.message);
    res.status(503).json({ ok: false });
  }
}
