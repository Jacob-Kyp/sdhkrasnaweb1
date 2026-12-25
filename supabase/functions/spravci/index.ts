// Edge funkce "spravci": seznam, přidání a odebrání správců webu.
// Volat smí jen přihlášený uživatel (ověřuje se tady, protože potřebuje klíč service_role, který zůstává jen na serveru).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!jwt) return json({ error: 'Nejste přihlášen.' }, 401);
    const { data: who, error: e0 } = await admin.auth.getUser(jwt);
    if (e0 || !who?.user) return json({ error: 'Nejste přihlášen.' }, 401);
    const me = who.user;

    const body = await req.json().catch(() => ({}));
    const list = async () => {
      const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      if (error) throw error;
      return data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at }));
    };

    if (body.action === 'list') return json({ users: await list(), me: me.id });

    if (body.action === 'create') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Zadejte platný e-mail.' }, 400);
      if (password.length < 8) return json({ error: 'Heslo musí mít aspoň 8 znaků.' }, 400);
      const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) return json({ error: /already|registered|exists/i.test(error.message) ? 'Uživatel s tímto e-mailem už existuje.' : error.message }, 400);
      return json({ ok: true, users: await list() });
    }

    if (body.action === 'delete') {
      const id = String(body.id ?? '');
      if (!id) return json({ error: 'Chybí uživatel.' }, 400);
      if (id === me.id) return json({ error: 'Sám sebe odebrat nemůžete.' }, 400);
      const users = await list();
      if (users.length <= 1) return json({ error: 'Musí zůstat aspoň jeden správce.' }, 400);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, users: await list() });
    }

    return json({ error: 'Neznámá akce.' }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
