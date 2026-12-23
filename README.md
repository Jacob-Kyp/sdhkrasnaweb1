# Web SDH Krásná – s přihlášením a správou obsahu

Statický web (bez sestavování) + databáze Supabase. Po přihlášení lze přidávat, upravovat, mazat a řadit vše: aktuality, fotky, plakáty, alba, odkazy, sponzory, partnery, výsledky soutěží, kontakty, texty stránek.

## 1. Supabase
1. Na supabase.com vytvořte nový projekt.
2. **SQL Editor** → vložte obsah `supabase/schema.sql` → Run.
3. Znovu SQL Editor → vložte obsah `supabase/seed.sql` → Run (nahraje všechen dosavadní obsah; spouštějte jen jednou).
4. **Authentication → Sign In / Providers → Email**: vypněte *Allow new users to sign up* (aby se nikdo cizí nemohl zaregistrovat).
5. **Authentication → Users → Add user**: zadejte e-mail a heslo správce (zaškrtněte Auto Confirm User). Tak vytvoříte i další správce.
6. **Project Settings → API**: zkopírujte *Project URL* a *anon public key*.

## 2. Nastavení webu
V souboru `js/config.js` doplňte `SUPABASE_URL` a `SUPABASE_ANON_KEY`. (Anon klíč je veřejný, zápis chrání přihlášení.)

## 3. GitHub a Vercel
1. Nahrajte celou složku do nového repozitáře na GitHubu.
2. Na vercel.com: *Add New → Project* → vyberte repozitář → Framework *Other*, žádný build příkaz, výstupní složka `.` → Deploy.
3. Hotovo. Změny v repozitáři se nasadí samy.

## Používání
- Dole na webu odkaz **Přihlásit se** (nebo adresa `/#/admin`).
- Po přihlášení se u stránek objeví tlačítka úprav; u aktualit tlačítka Upravit / Smazat. Přehled všeho je ve **Správě obsahu**.
- Fotky se nahrávají tlačítkem v editaci a ukládají do Supabase Storage (velké se zmenší na 1800 px).
- Původní obrázky jsou ve složce `media/` a jsou součástí repozitáře.
- Bez vyplněného `config.js` běží web v ukázkovém režimu (čte `data/seed.json`, nejde upravovat).

## Novinky ve správě
- **Kalendář akcí** (`/#/akce`): přidejte akci s datem, nejbližší se ukazují na úvodní stránce, proběhlé přejdou do archivu.
- **Výjezdy jednotky** (`/#/vyjezdy`): záznamy se řadí po letech s počtem výjezdů.
- **Nábor a dokumenty** (`/#/nabor`): texty upravíte v *Texty webu → Nábor*, soubory ke stažení (PDF…) nahrajete v *Dokumenty ke stažení*.
- **Koncepty:** u aktuality zvolte Stav „Koncept“, návštěvníci ji neuvidí, dokud ji nezveřejníte.
- Fotky se zvětšují kliknutím, v aktualitách je vyhledávání.
- **Úprava libovolného textu:** po přihlášení je vpravo dole tlačítko 🛠️ Upravit texty. Ťuknete na jakýkoli text na stránce a přepíšete ho. Změna platí všude, kde je přesně stejný text. Uloženo v tabulce settings (klíč `texty`).
- Nové sbírky nevyžadují žádnou změnu databáze.

## Poznámky
- Texty „Ve sboru od“ u vozidla Avia a telefon Ivany Fiedorové zatím chybí – doplníte ve správě.
- Zálohu dat uděláte v Supabase (Table editor → Export).
