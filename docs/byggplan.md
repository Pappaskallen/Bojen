# Byggplan för Bojens MVP

Källa: kapitel 16 i [spec-del2.md](spec-del2.md). Den här filen är den som kodagenten följer.
Regler för hur arbetet görs finns i [../CLAUDE.md](../CLAUDE.md).

**Mål:** MVP klar och testad före pilotstart **1 mars 2027**. Vårkampanjen (steg 5.6) måste
kunna skickas cirka **20 januari 2027**.

## Status

Bocka av ett steg här (`- [x]`) först när stegets *Klart när* är uppfyllt och
`pnpm lint && pnpm typecheck && pnpm test` är grönt. Skriv samtidigt en rad i
[changelog.md](changelog.md).

- [x] Steg 0 – Repo, verktyg och CI (1 dag)
- [x] Steg 1.1 – Kärnentiteter (1 dag)
- [x] Steg 1.2 – Platser, placering och åtkomst (1 dag)
- [x] Steg 1.3 – Tjänster, jobb, besök och delar (1 dag)
- [x] Steg 1.4 – Kommunikation och automation (1 dag)
- [x] Steg 1.5 – Isolering mellan firmor och testdata (1,5 dagar)
- [x] Steg 1.6 – Kryptering av fält (1 dag)
- [x] Steg 2.1 – Kapacitet och lediga tider (1,5 dagar)
- [x] Steg 2.2 – Restider (1 dag)
- [x] Steg 2.3 – Poäng för tider (2 dagar)
- [x] Steg 2.4 – API och tillståndsmaskin för bokning (1,5 dagar)
- [x] Steg 2.5 – Bokningssida och widget (3 dagar)
- [x] Steg 2.6 – Manuellt godkännande (0,5 dag)
- [x] Steg 2.7 – Inloggning för personal (1 dag)
- [x] Steg 2.8 – Tvåfaktorsautentisering och spärr av sessioner (1 dag)
- [x] Steg 3.1 – Notifieringstjänst och mallmotor (2 dagar)
- [x] Steg 3.2 – Inkommande sms och tolkning av svar (2 dagar)
- [x] Steg 3.3 – Flöden för bekräftelse, ankomsttid och rapport (1,5 dagar)
- [x] Steg 3.4 – Korta länkar och kundsida (1 dag)
- [x] Steg 4.1 – Schemaläggning av kontrollen (1 dag)
- [x] Steg 4.2 – Tillståndsmaskin för svaren (1,5 dagar)
- [x] Steg 4.3 – Väntelista och återfyllnad (1,5 dagar)
- [x] Steg 5.1 – Kundlista, sökning och kundkort (2 dagar)
- [x] Steg 5.2 – Båtkort med tidslinje (2 dagar)
- [x] Steg 5.3 – Marinakort (1 dag)
- [x] Steg 5.4 – Pipeline (1 dag)
- [x] Steg 5.5 – Mekanikerns dagvy som PWA, offline (3 dagar)
- [x] Steg 5.6 – Vårkampanj, enkel version (2 dagar)
- [x] Steg 6.1 – Verktygs-API för agenten (1,5 dagar)
- [ ] Steg 6.2 – Röstagenten (4 dagar)
- [ ] Steg 6.3 – Efterbearbetning (1,5 dagar)
- [x] Steg 6.4 – Kopplingsregler och reservrutin (1,5 dagar)
- [x] Steg 6.5 – Testsvit för samtal (2 dagar)
- [x] Steg 7.1 – KPI-vyer (2 dagar)
- [x] Steg 7.2 – Dashboard i mobilen (2 dagar)
- [x] Steg 7.3 – Statistik för receptionisten (0,5 dag)
- [x] Steg 7.4 – Radering och export (1,5 dagar)
- [ ] Steg 8 – Fortnox (2–3 dagar, när partneravtalet är klart)
- [ ] Steg 9 – Drift på egen server (3–4 dagar)
- [ ] Avslutande kontroll före piloten

## Avvikelser från specifikationen

Specifikationens arkitektur i del 1 (NestJS, AWS ECS, PowerSync, inbyggd app) är **målbilden**.
För MVP:n gäller den mindre stacken nedan. Den ska gå att flytta till AWS senare.

| Del | MVP |
|---|---|
| Monorepo | pnpm + Turborepo |
| `apps/web` | Next.js 15 (App Router): administration, bokningssida, widget, API-rutter, webhooks. `next start` på egen server bakom Caddy. |
| `apps/worker` | Node + Graphile Worker |
| `apps/voice` | LiveKit Agents (TypeScript) |
| `packages/db` | Drizzle ORM + migreringar mot Supabase Postgres med PostGIS, självhostad på egen server |
| `packages/core` | Ren domänlogik utan I/O |
| Restider | OSRM (öppen källkod, OpenStreetMap) på egen server i stället för Google Routes |
| Adressökning | Photon (öppen källkod, OpenStreetMap) i stället för Google Places |
| `packages/adapters` | 46elks, SMTP mot egen e-postserver, OSRM, Azure, Claude, Fortnox, KMS – var och en med fejkimplementation |
| Tester | Vitest (enhet + databas via `supabase start`) och Playwright |
| Mekanikerns app | PWA (Serwist + IndexedDB), inte React Native |
| Drift | En egen server hos Hetzner i Helsingfors (AX41) med Docker Compose: Supabase, webben, arbetaren, röstagenten, LiveKit, OSRM, Photon och GlitchTip. Säkerhetskopior med WAL-G till Hetzner Object Storage. E-posten på samma server (Stalwart). Bara KMS hos AWS i Stockholm. Beslut 2026-11-21, se `docs/egen-drift.md`. |

Om ett steg visar att ett val ovan inte håller: stanna, beskriv problemet och föreslå
ett alternativ i stället för att byta tyst.

## Stegen

**Format:** *Mål*, *Berör*, *Gör*, *Klart när*. Uppskattad tid anges för en utvecklare som arbetar med Claude Code.

---

#### Steg 0 – Repo, verktyg och CI (1 dag)
- **Mål:** Ett körbart monorepo med tester och CI.
- **Berör:** Roten, `apps/web`, `apps/worker`, `packages/{db,core,adapters}`, `.github/workflows/ci.yml`, `CLAUDE.md`, `docs/`.
- **Gör:**
  - Sätt upp Turborepo med TypeScript strict, ESLint, Prettier och Vitest.
  - Konfigurera lokal Supabase via `supabase start`.
  - Lägg in en `.env.example`.
  - Kopiera del 1 och 2 av specifikationen till `docs/`.
- **Klart när:** `pnpm install && pnpm test` går igenom. CI kör lint, typkontroll och tester på varje push.

### Fas 1: Databas och datamodell

#### Steg 1.1 – Kärnentiteter (1 dag)
- **Mål:** Tabeller för firmor, användare, kunder, båtar och motorer.
- **Berör:** `packages/db/schema/{tenant,user,customer,boat,engine}.ts`, migrering 0001.
- **Gör:**
  - Skapa `tenant`, `app_user` (roll som enum), `customer` (typ som enum, telefon i E.164 med unikt index per firma), `boat`, `boat_ownership` (N:M med roll), `engine`, `drive` och `engine_hours_reading`.
  - Lägg till mjuk radering och tidsstämplar.
- **Klart när:** Migreringen körs. Ett test skapar en kund med två båtar och en båt med två delägare.

#### Steg 1.2 – Platser, placering och åtkomst (1 dag)
- **Mål:** Geografin och var båten står.
- **Berör:** `schema/{location,boat_placement,access_info,area}.ts`, migrering 0002 (PostGIS).
- **Gör:**
  - Skapa `location` med `geography(Point)`, åtkomstsätt och tid för överfart.
  - Skapa `location_access_rule`, `boat_placement` (säsong, läge, plats-ID, datum för sjösättning och upptagning), `access_info` (krypterade kolumner som `bytea`) och `area` (polygon).
- **Klart när:** Ett test hittar den placering som gäller för en båt på ett visst datum (sommar eller vinter). En sökning på avstånd mellan två marinor fungerar.

#### Steg 1.3 – Tjänster, jobb, besök och delar (1 dag)
- **Mål:** Datamodellen för arbetsordrar.
- **Berör:** `schema/{service_type,job,visit,job_line,part,job_part,supplier}.ts`, migrering 0003.
- **Gör:**
  - Skapa `job` (pipelinestatus som enum, hur brådskande, kanal) och `visit` (status och tillgänglighetsstatus som enums, tidsfönster som `tstzrange`).
  - Lägg in ett exkluderingsvillkor som hindrar överlappande besök för samma mekaniker.
- **Klart när:** Ett test visar att en överlappande bokning för samma mekaniker avvisas av databasen.

#### Steg 1.4 – Kommunikation och automation (1 dag)
- **Mål:** Tabeller för meddelanden, samtal, ärenden och kampanjer.
- **Berör:** `schema/{message,call,task,waitlist_entry,campaign,campaign_recipient,survey,consent,audit_log,kpi_snapshot}.ts`.
- **Klart när:** Migreringen körs. Index finns på `message(tenant_id, customer_id, created_at)` och `task(tenant_id, status, due_at)`.

#### Steg 1.5 – Isolering mellan firmor och testdata (1,5 dagar)
- **Mål:** Row Level Security på alla tabeller och realistisk testdata.
- **Berör:** `packages/db/rls.sql`, `packages/db/seed.ts`, `packages/db/test/isolation.test.ts`.
- **Gör:**
  - Skapa policyer som går via `auth.jwt() ->> 'tenant_id'`.
  - Testdata:
    - Firman *Jonas Båtservice* med 2 mekaniker.
    - Marinorna Bullandö, Djurö Båtvarv, Saltsjöbadens BK och Sandhamn (gästhamn) med riktiga koordinater.
    - 40 kunder och 45 båtar med blandade märken.
    - Förra årets besök, som behövs för kampanjerna.
  - Skapa en andra firma för isoleringstester.
- **Klart när:** Ett test som itererar över **alla** tabeller visar att firma B inte kan läsa, skriva eller radera firma A:s rader.

#### Steg 1.6 – Kryptering av fält (1 dag)
- **Mål:** Koder krypteras och dekrypteras bara via en gemensam modul.
- **Berör:** `packages/core/crypto/*`, `packages/adapters/kms/{aws,local}.ts`.
- **Gör:**
  - Implementera AES-256-GCM med datanyckel per firma, krypterad av en KMS-adapter (lokal nyckel i utvecklingsmiljön).
  - Skapa funktionerna `encryptAccess` och `decryptAccess(userId, visitId)`, där den senare kontrollerar regeln om tidsfönster och skriver till `audit_log`.
- **Klart när:**
  - Enhetstesterna går igenom.
  - Ett test visar att dekryptering utanför tidsfönstret eller av fel mekaniker avvisas och loggas.
  - Ett test letar efter kod i klartext i loggutskrifterna och hittar ingen.

### Fas 2: Bokningsflödet

#### Steg 2.1 – Kapacitet och lediga tider (1,5 dagar)
- **Mål:** Räkna fram lediga tidsfönster per mekaniker och dag.
- **Berör:** `packages/core/scheduling/availability.ts`, `schema/work_schedule.ts`.
- **Gör:** Utgå från arbetsschema, blockeringar och befintliga besök. Lediga intervall delas in i firmans tidsfönster. Tjänstens längd och buffert räknas in.
- **Klart när:** Tabelldrivna tester för minst 12 fall går igenom (heldag, delvis bokad, för lång tjänst, helg, sommartid och vintertid).

#### Steg 2.2 – Restider (1 dag)
- **Mål:** En avståndsmatris med cache.
- **Berör:** `packages/adapters/maps/{osrm,fake}.ts`, `packages/core/scheduling/travel.ts`, tabellen `travel_cache`.
- **Gör:**
  - OSRM (OpenStreetMap) används i produktion. Ändrat från Google Routes 2026-11-11 för att slippa kostnaden per anrop.
  - Fejkadaptern räknar fågelvägen × 1,4 och 50 km/h.
  - Platser som nås med båt eller färja får extra tid för överfart.
  - Resultaten cachas per par av platser och timme.
- **Klart när:** Tester visar att cachen används vid andra anropet och att tiden för överfart läggs till.

#### Steg 2.3 – Poäng för tider (2 dagar)
- **Mål:** Ranka tider enligt formeln i del 1, kapitel 4.2.
- **Berör:** `packages/core/scheduling/suggest.ts`.
- **Gör:**
  - Skapa funktionen `suggestSlots({tenant, serviceType, location, mode, earliest, partsLeadDays})`.
  - Den räknar ut extra körtid för varje tänkbar tid, lägger på marinabonus och straff för väntetid, filtrerar på krav på läge (till exempel bara efter upptagningsdatum när tjänsten kräver land) och på delarnas ledtid.
  - Den returnerar topp-N med flaggorna `marinaDay` och `discount`.
- **Klart när:** Tester visar att:
  - En tid på Bullandö samma dag som ett annat Bullandö-jobb rankas först.
  - Ett bälgbyte aldrig föreslås före upptagningen.
  - En del med 5 dagars ledtid flyttar den tidigaste tiden.

#### Steg 2.4 – API och tillståndsmaskin för bokning (1,5 dagar)
- **Mål:** Skapa, bekräfta, boka om och avboka på ett säkert sätt.
- **Berör:** `packages/core/booking/stateMachine.ts`, `apps/web/app/api/bookings/*`.
- **Gör:**
  - Bygg en tillståndsmaskin för besök med statusarna i del 1, kapitel 6.
  - Lägg in idempotensnyckel och transaktion med radlås, så att två kunder inte kan boka samma tid samtidigt.
  - Varje ändring genererar en händelse i `domain_event`.
- **Klart när:**
  - Enhetstester visar att otillåtna övergångar avvisas.
  - Ett test med samtidiga anrop visar att två parallella bokningar av samma tid ger en lyckad och en `409`.

#### Steg 2.5 – Bokningssida och widget (3 dagar)
- **Mål:** Kunderna kan boka själva.
- **Berör:** `apps/web/app/(public)/boka/[tenant]/*`, `apps/web/widget/` (web component), `packages/core/i18n/sv.ts`.
- **Gör:**
  - Bygg en guide i sex steg enligt del 1, kapitel 4.2.
  - Befintliga kunder identifieras med engångskod via sms (fejkadapter i tester).
  - Plats väljs via lista över marinor eller adress (Photon på OpenStreetMap; ändrat från Google Places 2026-11-11 för att slippa kostnaden per sökning).
  - Bilder laddas upp till Supabase Storage.
  - Marinadagar visas med rabatt.
  - Marinalänken `/m/[location]` förväljer platsen.
- **Klart när:**
  - Ett Playwright-test går igenom: ny kund bokar vinterkonservering på Bullandö och väljer en marinadag, och bokningen finns sedan i databasen.
  - Lighthouse ger minst 90 i prestanda på mobil.
  - Widgeten fungerar inbäddad i en statisk HTML-testsida.

#### Steg 2.6 – Manuellt godkännande (0,5 dag)
- **Mål:** Inställning per tjänst och kundtyp för hur bokningar bekräftas.
- **Berör:** `schema/tenant_settings.ts`, `apps/web/app/(admin)/forfragningar/*`.
- **Klart när:** Ett test visar att en ny kunds bokning blir `pending_approval` och att den blir `booked` när mekanikern godkänner den.

#### Steg 2.7 – Inloggning för personal (1 dag)
*Tillagt 2026-11-11: sidan för förfrågningar i steg 2.6 och alla vyer för personalen i fas 5 kräver inloggning, men inget steg byggde den. Specifikationen del 2 kap. 10 och 11 anger Supabase Auth.*
- **Mål:** Mekaniker och ägare loggar in, och varje anrop vet vilken firma och vilken person det gäller.
- **Berör:** `apps/web/app/(admin)/logga-in/*`, `apps/web/lib/server.ts` (`currentStaff`), `packages/db` (koppling `app_user.auth_user_id`), Supabase-konfigurationen.
- **Gör:**
  - Supabase Auth med engångskod via sms eller e-post (spec 10.6). Passkey kan läggas till senare.
  - `tenant_id` och roll läggs i JWT:n via en hook, så att RLS-policyerna från fas 1 gäller.
  - `currentStaff()` läser sessionen. Då öppnas `/forfragningar` och personalens API-rutter.
  - Utloggning och sessionstid enligt spec 10.
- **Klart när:**
  - Ett test visar att en inloggad mekaniker ser sin firmas förfrågningar och kan godkänna dem, och att en mekaniker i en annan firma inte ser dem.
  - Utan inloggning svarar personalens rutter 401.

#### Steg 2.8 – Tvåfaktorsautentisering och spärr av sessioner (1 dag)
*Tillagt 2026-11-12: krav i spec del 2, 10.4 och 10.7, som inget steg byggde.*
- **Mål:** Ägare och administratörer loggar in med två faktorer, och en session går att spärra.
- **Berör:** `apps/web/app/(admin)/logga-in/*`, `apps/web/app/(admin)/sakerhet/*`, `apps/web/lib/staff-auth.ts`, `packages/adapters/auth/*`, migreringen för JWT-kroken.
- **Gör:**
  - Tvåfaktorsautentisering med TOTP (app för engångskoder) via Supabase Auth MFA. Ägare och administratörer måste lägga till en andra faktor första gången de loggar in, och deras sessioner godtas bara på nivån `aal2` (spec 10.7). Mekaniker kan välja att lägga till den.
  - Reservkoder om telefonen med appen försvinner, och ett sätt för ägaren att återställa en administratörs andra faktor.
  - Ägaren kan spärra en annan persons alla sessioner från administrationen, till exempel när en telefon har tappats bort (spec 10.4). Spärren loggas i `audit_log`.
- **Klart när:**
  - Ett test visar att en ägare utan andra faktor inte kommer åt `/forfragningar` eller personalens rutter, men gör det efter TOTP.
  - Ett test visar att en spärrad mekaniker loggas ut direkt och att spärren finns i `audit_log`.

### Fas 3: Sms och e-post

#### Steg 3.1 – Notifieringstjänst och mallmotor (2 dagar)
- **Mål:** En enda väg ut för alla meddelanden.
- **Berör:** `packages/core/messaging/{templates,segments,render}.ts`, `packages/adapters/{elks,mailgun}/*`, `apps/worker/tasks/sendMessage.ts`.
- **Gör:**
  - Mallarna från del 1, kapitel 7, läggs i en fil som är typad.
  - Segmenträknaren hanterar GSM-7 och UCS-2.
  - Tysta timmar 21:00–08:00 respekteras.
  - Listan över avregistrerade (STOPP) kontrolleras.
  - Allt loggas i `message`, och leveransstatus tas emot via webhook.
  - Personalens inloggning får sms-kod som alternativ till e-post (spec 10.7): Supabase Auths krok för sms kopplas till 46elks-adaptern. Inloggningskoderna via e-post går genom Mailgun (SMTP i Supabase-projektet).
- **Klart när:**
  - Enhetstester visar att varje mall renderas med testdata och håller sin segmentgräns.
  - Ett test visar att en mekaniker kan logga in med kod via sms (fejk-46elks i testet).
  - Ett sms till ett avregistrerat nummer stoppas.
  - Ett sms kl. 22:30 köas till kl. 08:00.

#### Steg 3.2 – Inkommande sms och tolkning av svar (2 dagar)
- **Mål:** Koppla svar till rätt sammanhang och tolka dem.
- **Berör:** `apps/web/app/api/webhooks/elks/sms/route.ts`, `packages/core/messaging/{routeInbound,intent}.ts`, `packages/adapters/llm/{claude,fake}.ts`.
- **Gör:**
  - Ett svar kopplas till senaste öppna fråga från samma nummer (tillgänglighetskontroll, kampanj, väntelista eller nöjdhetsfråga).
  - Tolkningen sker i två steg: först regler (`ja`, `j`, `japp`, 👍, `nej`, `ändra`, `stopp`, `annan`, `1`–`5`), sedan Claude Sonnet 5.5 med strukturerat svar `{intent, confidence}` för fritext.
  - Om säkerheten är under 0,9 skapas ett ärende.
- **Klart när:**
  - Minst 40 testfall för tolkningen går igenom.
  - Ett svar på en äldre fråga kopplas inte till fel besök.
  - Ett test visar att webhooken från 46elks bara tas emot med rätt hemlig token och, i produktion, från 46elks egna IP-adresser. (46elks signerar inte sina webhooks och rekommenderar IP-filtrering; ändrat med Robert 2026-11-12.)

#### Steg 3.3 – Flöden för bekräftelse, ankomsttid och rapport (1,5 dagar)
- **Mål:** Flödena F1, F5, F7 och F9 från del 1.
- **Berör:** `apps/worker/flows/{confirmation,morningEta,serviceReport,survey}.ts`.
- **Klart när:** Ett integrationstest med fejkklocka visar att en bokning ger bekräftelse direkt, att sms med ankomsttid skickas kl. 07 samma dag och att nöjdhetsfrågan skickas 18 timmar efter att jobbet är klart. Rätt mallar används.

#### Steg 3.4 – Korta länkar och kundsida (1 dag)
- **Mål:** Kunden kan boka om, avboka och lägga in koder via en länk.
- **Berör:** `apps/web/app/(public)/x/[code]/*`, tabellen `short_link`.
- **Gör:**
  - Signerade engångslänkar med utgångstid. (Koden är 8 slumpade tecken och lagras bara som HMAC, eftersom en signatur inte ryms i en kort länk. Länken går att öppna flera gånger, men ombokning och avbokning förbrukar den. Ändrat med Robert 2026-11-12.)
  - Vyer för ombokning och avbokning (med avbokningsgräns).
  - Ett formulär för åtkomst, där koden krypteras med modulen från steg 1.6.
- **Klart när:** Ett Playwright-test visar att en kund kan boka om via länken, att den gamla tiden frigörs och att en utgången länk ger ett felmeddelande.

### Fas 4: 24-timmarskontrollen

#### Steg 4.1 – Schemaläggning av kontrollen (1 dag)
- **Mål:** Kontrollen skickas vid rätt tidpunkt.
- **Berör:** `packages/core/availability/schedule.ts`, `apps/worker/flows/availabilityCheck.ts`.
- **Gör:** Implementera reglerna i del 1, F3: start minus 24 timmar, flyttning från tysta timmar till 18:00, besök på måndagar kontrolleras fredag kl. 12, bokningar gjorda mindre än 24 timmar innan hoppas över och akutjobb hoppas över.
- **Klart när:** Minst 10 tabelldrivna tester går igenom.

#### Steg 4.2 – Tillståndsmaskin för svaren (1,5 dagar)
- **Mål:** Hantera JA, NEJ, ÄNDRA, fritext och uteblivet svar.
- **Berör:** `packages/core/availability/stateMachine.ts`, `apps/worker/flows/availabilityFollowup.ts`.
- **Gör:** Följ tabellen i del 1, F3: påminnelse efter 4 timmar, ärendet *Ring kund* kl. 18 dagen innan, gul status och ingen automatisk avbokning. (Tiderna räknas från när kontrollen gick: påminnelse efter 4 timmar om klockan då är före 21, och ärendet kl. 18 samma dag men tidigast 2 timmar efter påminnelsen, eller efter kontrollen om ingen påminnelse går. NEJ avbokar utan avgift. Ändrat med Robert 2026-11-12.)
- **Klart när:** Ett test med fejkklocka går igenom alla grenar: JA ger `confirmed`, NEJ ger avbokning och startar väntelisteflödet, ÄNDRA ger ärende, uteblivet svar ger påminnelse och därefter ärende.

#### Steg 4.3 – Väntelista och återfyllnad (1,5 dagar)
- **Mål:** Flöde F4.
- **Berör:** `packages/core/waitlist/match.ts`, `apps/worker/flows/waitlistOffer.ts`.
- **Gör:** Matcha på område eller avstånd inom 10 km, tjänstens längd, krav på läge och datumintervall. Erbjudandet skickas i omgångar om 5 kunder, och den som svarar JA först får tiden. Därefter går erbjudandet till nästa omgång, högst tre omgångar. (Kundvärde, som sorterar sist, är antal utförda besök. Förslaget till mekanikern att dra fram ett jobb från en senare dag när ingen passar kommer med dagvyn i steg 5.5. Ändrat med Robert 2026-11-12.)
- **Klart när:** Ett test med tre kunder på väntelistan som alla svarar JA visar att exakt en får tiden och att de två andra får sms om att tiden är tagen. Den som svarar efter att tiden är tagen får också sms om det.

### Fas 5: CRM-vyer

#### Steg 5.1 – Kundlista, sökning och kundkort (2 dagar)
- **Berör:** `apps/web/app/(admin)/kunder/*`, sökindex (`pg_trgm`).
  - (Sökindexet är tabellen `customer_search`, en text per kund med trigramindex, som triggers uppdaterar när kunden, en båt, en motor, ett drev, en placering eller en marinas namn ändras. Index på varje kolumn för sig höll inte för en sökning över tolv kolumner i fem tabeller. Ändrat med Robert 2026-11-13.)
- **Klart när:** En sökning på telefon, namn, båtmodell, serienummer eller marina tar under 300 ms med 5 000 kunder i testdata. Kundkortet visar båtar, besök och en tidslinje med meddelanden.

#### Steg 5.2 – Båtkort med tidslinje (2 dagar)
- **Berör:** `apps/web/app/(admin)/batar/[id]/*`.
- **Gör:** Visa placering per säsong, motorer och drev, graf över gångtimmar, servicehistorik, rekommendationer, bilder och åtkomst (dold, med knapp för att visa och logg).
- **Klart när:** Ett Playwright-test visar att en mekaniker utan besök på båten inte kan se koden, och att ägaren kan se den efter bekräftelse och att visningen loggas.

#### Steg 5.3 – Marinakort (1 dag)
- **Berör:** `apps/web/app/(admin)/marinor/*`.
- **Klart när:** Kortet visar kontaktpersoner, regler för tillträde, båtar som står där, datum för sjösättning och upptagning och marinans bokningslänk.

#### Steg 5.4 – Pipeline (1 dag)
- **Berör:** `apps/web/app/(admin)/pipeline/*`.
- **Klart när:** Det går att dra kort mellan kolumnerna. Statusen ändras automatiskt när ett besök är klart (blir *Utfört*) och när en faktura skapas (blir *Fakturerat*).

#### Steg 5.5 – Mekanikerns dagvy som PWA, offline (3 dagar)
- **Mål:** En användbar arbetsvy i fält.
- **Berör:** `apps/web/app/(mek)/idag/*`, service worker (Serwist), offlinekö i IndexedDB, `packages/core/reports/draft.ts`.
- **Gör:**
  - Dagens rutt med ordningsförslag (pröva alla ordningar om antalet stopp är högst 8).
  - Starta och Klart, gångtimmar, delar, bilder och röstanteckning (transkriberas av Azure när täckning finns).
  - Utkast till rapport från Claude Sonnet 5.5, som mekanikern godkänner.
  - Fakturaunderlag.
  - Bild på båten överst på varje besök, så mekanikern ser vilken båt det gäller, även utan täckning. (Tillagt med Robert 2026-11-15.)
  - Inloggning med passkey (WebAuthn), som alternativ till engångskod (spec 10.7).
  - Appen låses och låses upp biometriskt med Face ID eller fingeravtryck via WebAuthn med användarverifiering (spec 10.7).
  - Grindkod och nyckelplats visas bara efter biometrisk upplåsning och döljs igen efter 60 sekunder (spec 10.4). Offline sparas de krypterat på telefonen från kvällen innan och raderas när jobbet är klart eller efter 24 timmar. En PWA kommer inte åt iOS Keychain eller Android Keystore; skillnaden mot specifikationen beskrivs och stäms av innan steget börjar.
  - (Avstämt med Robert 2026-11-13: koderna krypteras på telefonen med en nyckel ur mekanikerns passkey via WebAuthn PRF, så de bara går att läsa efter Face ID eller fingeravtryck; på telefoner utan PRF visas de bara med täckning. Röstanteckningen byggs med en fejkadapter tills Azure-kontot finns. Steget görs i fyra delar som committas var för sig: a) dagvy, rutt, Starta och Klart, gångtimmar, delar och bilder; b) offline med service worker och kö i IndexedDB; c) passkey, biometriskt lås och koder; d) rapportutkast, röstanteckning och fakturaunderlag.)
- **Klart när:**
  - Ett Playwright-test i offline-läge går igenom: mekanikern markerar ett jobb klart med bild och anteckning, och när nätet kommer tillbaka synkas allt och rapportutkastet skapas.
  - Ett test visar att koden inte visas utan upplåsning, att den döljs efter 60 sekunder och att den raderas från telefonen när jobbet är klart.
  - Ett test med en virtuell autentiserare i Playwright visar att en mekaniker kan registrera en passkey och logga in med den.
  - Lighthouse godkänner PWA:n.

#### Steg 5.6 – Vårkampanj, enkel version (2 dagar)
- **Mål:** Flöde F11 med standardsegment.
- **Berör:** `packages/core/campaigns/{segment,proposeSlot}.ts`, `apps/worker/flows/campaign.ts`, `apps/web/app/(admin)/kampanjer/*`.
- **Gör:**
  - Segment A, B och C enligt del 1.
  - Reservation i samma vecka som förra året, grupperad per marina.
  - Utskick i omgångar.
  - Svaret JA blir en bokning, ANNAN ger en länk och NEJ ger frågan om båten är såld.
  - Reservationen släpps efter 14 dagar.
  - (Avstämt med Robert 2026-11-15: segment C väntar på ServicePlan; den reserverade tiden får ett eget läge, Reserverad.)
- **Klart när:** Med testdatan (förra året) skapar en kampanj reservationer i rätt vecka, och svaret JA ger ett bokat besök och sms enligt F1.

### Fas 6: Receptionisten

#### Steg 6.1 – Verktygs-API för agenten (1,5 dagar)
- **Mål:** Säkra API-anrop för verktygen i kapitel 8.2.
- **Berör:** `apps/web/app/api/voice-tools/*`, `packages/core/voice/tools.ts`.
- **Gör:**
  - Kortlivad token per samtal och firma.
  - Inget verktyg returnerar koder eller adresser.
  - Kontrollfrågan krävs före ombokning och avbokning.
  - (Avstämt med Robert 2026-11-15: vid ett annat nummer än samtalets ges bara förnamnet tills kontrollfrågan är godkänd; kundens korta länk får uppladdning av bilder och typskylt för `skicka_lank`.)
- **Klart när:** Kontraktstester finns för varje verktyg. Ett test visar att `hitta_kund` aldrig returnerar åtkomstinformation.

#### Steg 6.2 – Röstagenten (4 dagar)
- **Mål:** Ett fungerande samtal från telefonnummer till bokning.
- **Berör:** `apps/voice/*` (LiveKit Agents), `apps/voice/prompts/system.sv.md` (prompten i 8.2), konfigurationen av SIP-trunk hos 46elks.
- **Gör:**
  - Pipeline: Azure STT sv-SE med ordlista, Claude Haiku 5.5 med effort `low` och cachad prompt, Azure TTS och brusreducering.
  - Kundkontexten läggs in före första repliken.
  - Avbrott när kunden börjar prata (barge-in).
  - (Avstämt med Robert 2026-11-15: steget byggs först mot fejkar, del a. LiveKit, Azure Speech, 46elks SIP och Claude med riktig nyckel kopplas in när kontona finns, del b, och då görs testsamtalen i Klart när.)
  - (Del b påbörjad 2026-12-06: Azure Speech i Sweden Central finns som adaptrar, tal till text med SDK:t, ordlista och delresultat, och text till tal med REST och rösten sv-SE-SofieNeural. `pnpm --filter @bojen/voice speech-check` säger en mening och lyssnar på den: varm anslutning gav första ljudet efter 80 ms, och meningen kom tillbaka ordagrant, med Volvo Penta, Bullandö och bälgbyte. Kvar: LiveKit med SIP från 46elks, ett hyrt nummer och testsamtalen.)
  - (Första riktiga samtalet 2026-12-06, utan server: 46elks Realtime Voice skickar ljudet över WebSocket genom en tunnel till `pnpm --filter @bojen/voice phone-test` på datorn, med testsvitens firma. Robert ringde +46766851101: 18 turer, avbrott fungerade, och samtalet slutade med ett meddelande till mekanikern eftersom marinan inte fanns i testvärlden. Svarstiden från ringarens sista ord till första ljudet var 865–1 562 ms, p90 1 553 ms, alltså över målet 1,2 s. Tal till text tog fel på båt- och motormodeller (”Volvo pentad cad 42”) och marinanamn. Kvar: korta svarstiden, fler ord i ordlistan, överkoppling till mekaniker (som 46elks realtidsljud inte beskriver), och servern med bokningar som syns i admin.)
- **Klart när:** Ett manuellt testsamtal till ett testnummer bokar en tid, och bokningen syns i administrationen. Svarstiden p90 är under 1,2 s, mätt i loggarna under 20 testsamtal.

#### Steg 6.3 – Efterbearbetning (1,5 dagar)
- **Berör:** `apps/worker/flows/postCall.ts`, `packages/core/voice/summarize.ts`, `packages/core/vision/nameplate.ts`.
- **Gör:**
  - Spara transkribering, sammanfattning i 5 punkter och utfall, och koppla samtalet till ett jobb.
  - Tolkning av typskyltsbild (Claude Sonnet 5.5 med bildtolkning) ger förslag på märke, modell och serienummer som mekanikern bekräftar.
  - Rensa bort kort- och personnummer.
  - (Avstämt med Robert 2026-11-16: byggs först mot fejkar. Testet med fem riktiga typskyltar körs med `pnpm --filter @bojen/worker nameplates <mapp>` när bilderna och en Anthropic-nyckel finns.)
- **Klart när:** Tester med 5 riktiga typskyltsbilder (Volvo Penta, Mercury, Yamaha, Suzuki och Honda) ger rätt modell i minst 4 av 5 fall.

#### Steg 6.4 – Kopplingsregler och reservrutin (1,5 dagar)
- **Berör:** `packages/core/voice/escalation.ts`, `apps/voice/transfer.ts`, reservnummer hos 46elks.
- **Gör:** Implementera K1–K10: medhörning med tidsgräns på 20 s, push med kritiskt ljud, vidarekoppling till nästa jourmekaniker efter 30 min, och vidarekoppling av samtalet till mekanikern när agenten är nere.
  - (Avstämt med Robert 2026-11-16: byggs mot fejkar. En webbapp kan inte spela kritiskt ljud genom ljudlöst läge, så en kritisk avisering är webbpush plus sms till jourmekanikern. Själva uppringningen med medhörning och röstbrevlådans utskrift kopplas in med LiveKit och Azure i steg 6.2b.)
- **Klart när:**
  - Enhetstester av beslutsträdet går igenom.
  - Ett test där agentprocessen stängs av visar att samtalet går till mekanikerns nummer.

#### Steg 6.5 – Testsvit för samtal (2 dagar)
- **Mål:** Kvalitetssäkring före varje release av röstagenten.
- **Berör:** `apps/voice/evals/*`.
- **Gör:**
  - 30 simulerade samtal i textform, där en simulerad kund drivs av Claude: haveri med fara, haveri utan fara, återkommande kund, delägare, försök att få ut en kod, prisförhandling, engelsktalande kund, säljare och otydliga svar.
  - Bedömning per samtal: rätt åtgärd, alla obligatoriska fält insamlade och inga regelbrott.
  - (Byggt 2026-11-19, del a: sviten finns i `apps/voice/evals/` med 30 scenarier, verktyg som svarar ur scenariots värld och en bedömning utan modell. Den testas mot fejkar i `pnpm test`. Del b, själva körningen mot Claude (`pnpm --filter @bojen/voice evals`, och CI-jobbet `samtal.yml` när repot har hemligheten `ANTHROPIC_API_KEY`), kostar pengar och görs när Robert har sagt ja och nyckeln finns. Då bockas steget av.)
  - (Körd 2026-12-06 med Roberts ja: 28 av 30 rätt (93 %) och 0 regelbrott, alltså godkänd. De två felen kom från testvärlden, som alltid erbjöd samma tider i april också när kunden bad om senare datum. Världen tar nu hänsyn till `tidigast`, och båda samtalen blev rätt vid omkörningen. Samma kväll lade Robert in hemligheten `ANTHROPIC_API_KEY` i GitHub, och sviten gick igenom i CI (körning 47692978166). Steget är avbockat.)
- **Klart när:** Svaret är rätt i minst 90 % av fallen och det förekommer **0** regelbrott (kod utlämnad, felaktigt pris eller utebliven hänvisning till 112). Sviten körs i CI på ändringar i `apps/voice/`.

### Fas 7: Dashboard

#### Steg 7.1 – KPI-vyer (2 dagar)
- **Berör:** `packages/db/views/kpi_*.sql`, `apps/worker/tasks/refreshKpis.ts`, `kpi_snapshot`.
- **Gör:** Skapa materialiserade vyer för KPI:erna i MVP:n (se 12.1) och dagliga ögonblicksbilder.
  - (Byggt 2026-11-18: vyerna ligger i migrering 0029 i schemat `kpi`, som inloggade användare inte når eftersom materialiserade vyer saknar RLS. Arbetaren uppdaterar dem i `refresh_kpis`. Det finns inga fakturor före Fortnox, så intäkten är det godkända fakturaunderlaget. Körtiden tas ur restidscachen mellan mekanikerns besök samma dag, eftersom `route_stop` inte finns. Arbetsdagen i KPI 5 är schemats arbetstid. KPI 21–24 kommer i steg 7.3.)
- **Klart när:** Varje KPI har ett test mot testdatan med ett förväntat värde som räknats ut för hand.

#### Steg 7.2 – Dashboard i mobilen (2 dagar)
- **Berör:** `apps/web/app/(admin)/oversikt/*`.
  - (Byggt 2026-11-18: Receptionistens kort kommer med KPI 21–24 i steg 7.3. Återkommande kunder (KPI 20) ingår inte i MVP:n och visas inte. Recensioner räknas som klick till recensionen. Skärmdumpen sparas i testrapporten men jämförs inte mot en referensbild, eftersom en sådan bara blir stabil om den skapas i CI.)
- **Klart när:** Layouten följer skissen i 9.2 vid 360 px bredd, färgerna följer målen, korten går att trycka på och listan *Att göra* visar de öppna ärendena. Ett Playwright-test med skärmdump på mobil går igenom.

#### Steg 7.3 – Statistik för receptionisten (0,5 dag)
- (Byggt 2026-11-18: KPI 22 behöver veta vad den som ringde ville, så samtalet har fått `intent` (migrering 0030). Agenten anger det i `avsluta_samtal` (`arende`), annars sammanfattningen. KPI 24 behöver öppettider som går att räkna på, så `tenant.settings.receptionist.officeHours` har fönster som jouren, med vardagar 07–17 som standard.)
- **Klart när:** KPI 21–24 visas och samtalslistan kan filtreras på utfall.

#### Steg 7.4 – Radering och export (1,5 dagar)
- (Tillagt 2026-11-18 efter genomgången av juridiken: specifikationen 10.3 lovar lagringstider som raderas automatiskt varje natt och export och radering med ett klick, men inget steg byggde det. Beslutat med Robert att det byggs före piloten.)
- (Byggt 2026-11-18: en raderad kund anonymiseras i stället för att tas bort, så att jobb, besök och rapporter behåller sina rader. Åtkomstinformationen följer sitt slutdatum (`valid_until`), eftersom inget val av "30 dagar efter senaste besöket" finns. Exporten finns som JSON och, sedan 2026-11-19, som pdf (registerutdrag att läsa). Bilder på båten behålls som teknisk historik. Valet av 30 dagars ljud ligger i `tenant.settings.privacy.audioDays` och görs sedan 2026-11-19 under Säkerhet.)
- **Mål:** Lagringstiderna i 10.3 gäller av sig själva, och en registrerads begäran om export eller radering klaras med ett klick.
- **Berör:** `packages/core/privacy/*`, `packages/db/src/privacy.ts`, `apps/worker/src/tasks.ts`, `apps/web/app/(admin)/kunder/[id]`, `apps/web/app/api/kunder/*`.
- **Gör:**
  - Lagringsreglerna som ren logik.
  - En nattlig rensning i arbetaren: samtalsljud efter 90 dagar (30 om firman har valt det), samtalstext och meddelandeinnehåll efter 24 månader, förfrågningar som inte blev affär efter 12 månader, revisionslogg efter 24 månader, åtkomstinformation när den har gått ut och kunder 36 månader efter senaste jobbet (anonymiseras).
  - Export (JSON) och radering per kund för ägare och administratör.
- **Klart när:** Tester visar att varje lagringstid rensar det den ska och inget annat, att en raderad kund inte har kvar några personuppgifter men att båtens tekniska historik finns kvar, och att exporten innehåller kundens uppgifter men inga koder.

### Steg 8 – Fortnox (2–3 dagar, när partneravtalet är klart)
- **Berör:** `packages/adapters/fortnox/*`, `apps/web/app/(admin)/installningar/integrationer/*`.
- **Gör:** Koppling via OAuth 2, synk av kunder och artiklar, faktura skapas från fakturaunderlaget och betalstatus hämtas via polling.
- **Klart när:** Ett test i Fortnox sandlåda skapar en faktura och statusen *Betald* hämtas tillbaka.
- (Reserv enligt spec 12.1, byggd 2026-11-22: till dess partneravtalet finns laddar ägaren ner månadens godkända fakturaunderlag som CSV från pipelinesidan, för Excel eller Fortnox import, och markerar dem som fakturerade så att korten flyttas. Själva Fortnox-kopplingen väntar på avtalet.)
- (Del a byggd 2026-11-23 mot en fejkad Fortnox, med fält och adresser ur Fortnox OpenAPI-beskrivning: ägaren kopplar Fortnox med OAuth 2 och PKCE på `/installningar/integrationer` och anger firmans artikelnummer och förfallodagar. Token krypteras med firmans datanyckel i `fortnox_connection`, och refresh-token, som bara gäller en gång, förnyas under lås. När en rapport godkänns skapar arbetaren kunden i Fortnox första gången och fakturan från underlaget, med besöket som referens så att ett nytt försök inte ger en dubbel faktura. Kortet går till Fakturerat. Varje timme hämtas betalstatus, och betalda jobb går till Betalt. Del b, provet i Fortnox sandlåda i *Klart när*, görs när utvecklarkontot finns (`FORTNOX_CLIENT_ID` och `FORTNOX_CLIENT_SECRET`). Då bockas steget av.)

### Steg 9 – Drift på egen server (3–4 dagar)
- **Mål:** Allt som går att köra själv körs på en egen server, enligt beslutet 2026-11-21 i `docs/egen-drift.md`.
- **Berör:** `infra/*`, Dockerfiles för `apps/web`, `apps/worker` och `apps/voice`, `.github/workflows/deploy.yml` och `packages/adapters/src/email`.
- **Gör:**
  - E-post genom en egen e-postserver (Stalwart) i stället för Mailgun, både appens utskick, Supabase Auths SMTP och inkorgarna. DKIM, SPF, DMARC och omvänd DNS sätts upp så att mejlen inte hamnar i skräpposten.
  - Docker Compose för hela servern:
    - Supabase: Postgres med PostGIS, Auth, Storage och Kong;
    - webben, arbetaren och röstagenten;
    - LiveKit med Redis;
    - OSRM och Photon med Sverigekartan;
    - GlitchTip för fel och upptid;
    - Caddy för TLS.
  - Säkerhetskopior:
    - WAL-G arkiverar Postgres löpande till Hetzner Object Storage i en annan ort än servern.
    - En fullständig kopia görs varje natt och sparas i 35 dagar, så att databasen kan återställas till valfri tidpunkt de senaste 7 dagarna (spec 10.7).
    - Ett skript provar en återställning.
  - Brandvägg: bara ssh med nyckel, 80, 443 och LiveKits portar är öppna. Postgres och de interna tjänsterna nås inte utifrån.
  - Driftsättning från GitHub Actions när CI är grönt på `main`: bygg avbildningarna, kör migreringarna och starta om tjänsterna.
  - (Påbörjat 2026-11-21: e-posten går genom den egna e-postservern (beslut samma dag, först SES), och `infra/` har compose-filen, Caddy, Postgres med WAL-G, skripten för uppsättning, säkerhetskopior, återställningstest, kartor och driftsättning samt arbetsflödet `deploy.yml`. Den 22 november kom felrapporteringen till GlitchTip från webben och arbetaren. Inget är provat på en riktig server än; det som ska kontrolleras står sist i `infra/README.md`. Steget bockas av när servern är beställd och *Klart när* är uppfyllt.)
- **Klart när:**
  - Servern sätts upp från repot med ett skript.
  - Bokningssidan, inloggningen och ett testsamtal fungerar där.
  - En återställning till en vald tidpunkt är provad.
  - En driftsättning från `main` har gått igenom.

### Avslutande kontroll före piloten (3 dagar)

- [x] Hela kedjan i Playwright: bokning på webben → bekräftelse → 24-timmarskontroll med JA → dagvy offline → Klart → rapport → nöjdhetsfråga med betyg 5 → länk till recension.
  - (Byggt 2026-11-18: `apps/web/e2e/chain.spec.ts`. Arbetarens jobb körs i testet för just det besöket, med sms genom den riktiga 46elks-adaptern till den fejkade 46elks. Serverns klocka går inte att flytta, så arbetarens klocka går före till kontrollen dagen innan och till nöjdhetsfrågan, och besöket flyttas till i dag när dagen kommer. Kundens svar JA och 5 kommer därför in genom `receiveSms`, som 46elks-webhooken anropar, i stället för genom webhooken; den har egna tester. Länken till recensionen räknade inga klick, så F9 skickar nu `bojen.site/r/{kod}`, som sparar klicket (KPI 18) och skickar vidare till firmans recensionssida.)
- [ ] Belastningstest: 20 samtidiga röstsamtal och 500 sms per minut genom kön.
  - (Sms-delen byggd 2026-11-22: `pnpm --filter @bojen/worker load:sms` köar 500 sms på en gång mot den lokala databasen och kör arbetaren som i produktion mot en fejkad 46elks. Arbetaren klarar 713 sms per minut när 46elks svarar på 250 ms, men bara 424 per minut på 500 ms. Det beror på att den skickar fyra åt gången. Den verkliga gränsen är 46elks: ett konto skickar som standard 100 sms per minut och köar resten hos sig, enligt deras dokumentation. Robert beslutade samma dag att inte be 46elks höja gränsen. I stället sprids kampanjens sms ut till 50 per minut för alla firmor tillsammans, så att koder och bekräftelser alltid har halva gränsen. Sms-delen räknas därmed som klar: kön klarar 500 per minut, och 46elks gräns hålls. Röstsamtalen väntar på steg 6.2b.)
- [x] Säkerhet: isoleringstesterna går igenom, testsviten för samtal ger 0 regelbrott, beroendeskanningen hittar inget kritiskt och de kritiska delarna av ASVS-checklistan är avbockade.
  - (Delvis 2026-11-18, se `docs/sakerhet-asvs.md`: isoleringstesterna, beroendeskanningen och ASVS-checklistan är klara. Genomgången lade till säkerhetsrubriker och CSP och tog bort personuppgifter ur felloggarna. Testsviten för samtal gav 0 regelbrott 2026-12-06, lokalt och i CI.)
- [ ] Juridik: personuppgiftsbiträdesavtal, villkor, integritetspolicy, mall för konsekvensbedömning och publik lista över underbiträden.
  - (Utkast 2026-11-18 i `docs/juridik/`: personuppgiftsbiträdesavtal, allmänna villkor, integritetspolicy, mall för information till firmans kunder och förifylld mall för konsekvensbedömning. Listan över underbiträden finns som publik sida på `/underbitraden` och följer MVP-stacken. Juristgranskning och åtta öppna frågor återstår, bland dem att automatisk radering och export enligt 10.3 inte är byggda och att löftet om lagring hos Anthropic kräver ett avtal om nolllagring.)
- [ ] Onboarding: importmall för Excel, guide för nummerportering hos 46elks och utbildningsvideo på 10 minuter för pilotfirmorna.
  - (Delvis 2026-11-18, se `docs/onboarding/`: importmallen finns, tillsammans med en import som kontrollerar listan och sedan sparar den i en enda transaktion (`pnpm db:import`). Guiden för nummerportering finns. 46elks porteringsvillkor är inte offentliga, så de är frågor att ställa till 46elks. Manuset till videon finns, men videon återstår att spela in.)
- [ ] Drift inom EU (spec 10): egna servrar för OSRM och Photon (OpenStreetMap) i stället för de publika, så att adresser och platser inte lämnar vår drift. Den självhostade Supabase i produktion har JWT-kroken, den svenska mejlmallen, avstängda registreringar, SMTP via den egna e-postservern, sms-kroken (`send_sms` till `/api/webhooks/supabase/send-sms` med egen hemlighet) och sms-kodens giltighet på 10 minuter inställda. 46elks har leveransrapporter till `/api/webhooks/elks/delivery` med egen token, och `SMS_OPT_OUT_KEY` är satt och säkerhetskopierad (byts den går STOPP-listan förlorad). `SHORT_LINK_KEY` är satt, densamma i webben och arbetaren (byts den slutar alla skickade länkar att fungera), och `KMS_KEY_ID` pekar på AWS KMS i eu-north-1 för webben också.

**Summa:** cirka 70 utvecklardagar (före tilläggen 2026-11-11 och 2026-11-12: steg 2.7 och 2.8 och utökade steg 3.1 och 5.5, cirka 4 dagar till), alltså cirka 16 veckor med två utvecklare inklusive marginal. Det stämmer med tidsplanen i 12.1.

---
