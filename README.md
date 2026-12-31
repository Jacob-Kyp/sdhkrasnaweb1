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

## Novinky: dotace, prevence, tmavý režim, historie, správci

- **Nové stránky:** Dotace a podpora (`#/dotace`), Prevence a rady (`#/prevence`); na stránce Technika přibyly sekce Vybavení jednotky a Cvičení jednotky. Obsah se přidává v administraci (Správa obsahu).
- **Číslo účtu a sociální sítě:** Správa → Texty webu → „Číslo účtu a sociální sítě“. Zobrazí se jen vyplněné.
- **Tmavý režim:** přepíná se automaticky podle zařízení (`prefers-color-scheme`).
- **Rychlé fotky:** v `media/mini/` jsou zmenšené náhledy; nahrávané fotky si vytvoří náhled samy. Plná fotka se otevře po kliknutí.
- **Záloha:** Správa obsahu → Stáhnout zálohu (JSON se všemi daty). Obnova se nedělá automaticky.
- **Historie změn:** spusťte jednou `supabase/historie.sql` v SQL editoru Supabase (nebo migrací). Pak je v administraci „Historie změn“ s tlačítkem Vrátit zpět.
- **Správci:** administrace → „Správci a heslo“. Využívá Edge Function `spravci` (`supabase/functions/spravci/index.ts`), kterou je potřeba nasadit (`supabase functions deploy spravci --no-verify-jwt`).

## Čitelnost a ovládání

- Tlačítka **A− / A+** v hlavičce mění velikost písma (100, 115, 130, 150 %). Volba se pamatuje v prohlížeči návštěvníka.
- Velikosti písma v CSS pište v `rem`, ne v `px`, jinak se nebudou zvětšovat.
- Ovládací prvky mají výšku aspoň 44 px, web jde ovládat klávesnicí (Přejít na obsah, Esc zavírá menu).

## Aby se databáze nepozastavila

Bezplatný plán Supabase pozastaví projekt s nízkým provozem. `vercel.json` proto čtyřikrát denně spouští `api/ping.mjs`, který z databáze přečte pár řádků. Kontrola: otevřete `/api/ping`, má vrátit `"ok": true`.

## Automatické zálohy

Databáze se zálohuje sama každé pondělí v 2:30 UTC (`supabase/zalohy.sql`, úloha pg_cron `tydenni-zaloha`) a drží posledních 8 záloh v tabulce `zalohy`. Správa obsahu → Automatické zálohy: Stáhnout nebo Vrátit smazané. Zálohy jsou ve stejném projektu Supabase a neobsahují soubory fotek.
