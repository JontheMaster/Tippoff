<div align="center">

<img src="web/public/logo.svg" width="96" alt="Tippoff-Logo" />

# Tippoff

**Das Tippspiel für die Basketball-Wochenenden im Verein.**<br />
Jede Woche 2–3 ausgewählte Spiele, ein Tipp pro Spiel, Spiel-Coins statt Geld.

[![Deploy](https://github.com/JontheMaster/Tippoff/actions/workflows/deploy.yml/badge.svg)](https://github.com/JontheMaster/Tippoff/actions/workflows/deploy.yml)
[![Live](https://img.shields.io/badge/live-tippoff.jonathansommerer.me-F26B1D)](https://tippoff.jonathansommerer.me)
![PWA](https://img.shields.io/badge/PWA-installierbar-16120F)

<br />

<img src="docs/screenshots/wochenende.jpg" width="240" alt="Startseite mit den Spielen des Wochenendes" />
&nbsp;
<img src="docs/screenshots/tipp.jpg" width="240" alt="Tipp abgeben mit Einsatz und möglichem Gewinn" />
&nbsp;
<img src="docs/screenshots/rangliste.jpg" width="240" alt="Rangliste der Saison" />

</div>

> [!NOTE]
> Tippoff ist ein Spaßprojekt unter Freunden. **Coins sind reines Spielgeld:** Man kann sie weder kaufen noch gegen Geld oder Preise eintauschen.
> Die App läuft im kleinen Kreis im Testbetrieb, mit echten Spielen des Vereins.

## Worum geht's?

Am Wochenende spielen viele Teams eines Vereins, von der U14 bis zu Herren und Damen. Tippoff macht daraus jede Woche eine kleine Runde:

1. **Montag** steht fest, welche 2–3 Spiele diese Woche getippt werden. Die App schlägt sie vor, ein Admin kann tauschen.
2. **Bis zum Anwurf** tippt jeder, wer gewinnt, und setzt dafür Coins.
3. **Donnerstag um 18 Uhr** gibt es eine Erinnerung, falls noch Tipps fehlen.
4. **Nach dem Spiel** wird automatisch abgerechnet, sobald das Ergebnis eingetragen ist. Danach geht's in die Rangliste.

## Funktionen

Das ist der geplante Umfang. Was davon schon fertig ist, steht in der [Roadmap](#roadmap).

- 🏀 **Wochenrunde** mit 2–3 Spielen, automatisch vorgeschlagen (Abwechslung, Spannung laut Tabelle, Heimspiele)
- 🪙 **Coins:** 1.000 zum Start, jeden Montag 100 dazu
- 📈 **Pool-Quote mit Startpolster:** funktioniert schon mit 5 Leuten fair
- 👀 **Fair Play:** Wer auf wen gesetzt hat, sieht man erst ab Anwurf
- 📊 **Formkurve:** Zu jedem Spiel die letzten 5 Ligaspiele beider Teams, Tabellenplatz und direkter Vergleich
- 🏆 **Rangliste** für die Saison und den Tipper des Wochenendes
- 🔔 **Erinnerung** per Push (auch auf dem iPhone) oder E-Mail
- 📱 **Als App installierbar** über „Zum Home-Bildschirm“, ohne App Store
- 🛠️ **Admin-Bereich:** Spiele tauschen oder neu würfeln, Einladungscodes, Ergebnisse von Hand eintragen

## Die Quote

Alle Einsätze auf ein Spiel landen in einem Topf, und die Gewinner teilen ihn sich. Damit das auch in einer kleinen Gruppe klappt, legt das „Haus“ virtuell **S = 100 Coins auf jede Seite**:

```
Quote(Team X) = (alle Einsätze + 2·S) / (Einsätze auf X + S)
Auszahlung    = Einsatz × Quote
```

| Lage | Quote Team A | Quote Team B |
|---|---:|---:|
| noch keine Tipps | 2,00 | 2,00 |
| 4 × 100 auf A, 1 × 100 auf B | 1,40 | 3,50 |
| alle 5 × 100 auf A | 1,17 | 7,00 |
| 20 Leute: 1.400 auf A, 600 auf B | 1,47 | 3,14 |

In der App steht diese Erklärung mit Beispielen unter **Profil → Spielregeln**.

Wer richtig liegt, bekommt also **immer mehr zurück als gesetzt**, auch wenn alle dasselbe tippen. Je mehr Leute mitspielen, desto weniger fällt das Polster ins Gewicht und desto mehr wird es ein echter Pool.

## Technik

| Bereich | Umsetzung |
|---|---|
| Frontend | [Vite](https://vite.dev) · React · TypeScript · [vite-plugin-pwa](https://vite-pwa-org.netlify.app) · Schrift [Geist](https://vercel.com/font) |
| Backend | [Supabase](https://supabase.com): Postgres mit Row Level Security, Auth (E-Mail, Google), Edge Functions, `pg_cron` |
| Spiellogik | Postgres-Funktionen. Tipps, Quoten und Abrechnung laufen in der Datenbank und lassen sich vom Browser aus nicht manipulieren |
| Spieldaten | Daten-Job holt Spielplan, Ergebnisse und Tabellen aus TeamSL ([Notizen](docs/TEAMSL-API.md)) |
| Hosting | GitHub Pages, Deploy per GitHub Action bei jedem Push auf `main` |

```
TeamSL ──(Cron → Edge Function „sync“)──► Supabase Postgres ◄──── PWA (GitHub Pages)
                                           RLS + RPC-Funktionen     supabase-js
```

## Projektstruktur

```
.
├── web/                    PWA (Vite + React + TS)
│   ├── public/             Logo, Icons, Favicon
│   └── src/
│       ├── components/     AppShell, Spielkarte, Wett-Sheet, Rundenkopf, Icons
│       ├── pages/          Wochenende, Tipps, Rangliste, Profil
│       ├── lib/            Supabase-Client, Quoten, Formatierung
│       └── styles/         Design-Tokens und Komponenten-CSS
├── supabase/
│   ├── migrations/         Schema, RLS, RPC-Funktionen
│   ├── functions/          Edge Functions (sync, notify)
│   └── tests/              SQL-Rollback-Tests gegen die Datenbank
├── docs/                   Plan, API-Notizen, Screenshots
└── .github/workflows/      Deploy auf GitHub Pages
```

## Lokal entwickeln

Voraussetzung: Node.js 24 oder neuer.

```bash
cd web
npm install
npm run dev        # http://localhost:5173
```

| Befehl | Was er tut |
|---|---|
| `npm run dev` | Entwicklungsserver mit Hot Reload |
| `npm run build` | Typprüfung und Produktions-Build nach `web/dist` |
| `npm run lint` | Code-Prüfung mit oxlint |
| `npm run icons` | Favicon und App-Icons aus `public/logo.svg` neu erzeugen |

`web/.env` enthält nur öffentliche Werte (Supabase-URL und Publishable Key). Schutz kommt über Row Level Security. Geheime Schlüssel gehören nie ins Repo.

## Deploy

Jeder Push auf `main` startet [`deploy.yml`](.github/workflows/deploy.yml): `npm ci` → Lint → Build → GitHub Pages.

- Die App läuft unter der Subdomain **tippoff.jonathansommerer.me** (Settings → Pages → Custom domain, CNAME beim Domain-Anbieter).
- GitHub Pages kennt keine Umleitungen. Der Build legt deshalb eine `404.html` als Kopie der App an, damit Adressen wie `/rangliste` auch beim Neuladen funktionieren.

### Backend (Supabase)

- Schema, Rechte und Cron-Jobs liegen als Migrationen in [`supabase/migrations/`](supabase/migrations).
- Die Edge Function [`sync`](supabase/functions/sync) holt Spiele, Hallen und Tabellen. `pg_cron` ruft sie Fr–So alle 15 Minuten auf, Mo–Do stündlich.
- Abgefragt werden zwei Vereinsnummern: `1476` (Post SV Nürnberg) und `5007`. Unter dieser zweiten Nummer führt der DBB das WNBL-Team. Es heißt in der App „WNBL“, damit man es nicht mit der U18w1 aus der Bezirksliga verwechselt.
- Der Aufruf weist sich mit einem Geheimnis aus dem Supabase-Vault aus (`sync_secret`, zusätzlich `project_url`). Beide werden einmalig per `vault.create_secret(...)` angelegt und stehen nie im Repo.
- Die reine Sync-Logik (Zeitzonen, Kurznamen, Hauptliga, Status) ist in `teamsl.ts` gekapselt und wird mit `npm test` geprüft.
- Für die Formkurve holt der Sync einmal am Tag den Ligaspielplan der Ligen mit anstehenden Rundenspielen und speichert alle gespielten Partien in `league_results`, auch die zwischen fremden Vereinen. `match_forms()` liefert daraus pro Spiel die letzten 5 Spiele beider Teams, den Tabellenplatz und den direkten Vergleich.
- Tippen, Abrechnung, Erstattungen und Wochengeld laufen ausschließlich in Postgres-Funktionen (`place_bet`, `settle_due`, `weekly_allowance` …). Das Guthaben ist die Summe des Buchungsjournals `ledger`.
- Anmeldung: Supabase Auth mit E-Mail/Passwort und Google. Für Google braucht es einen OAuth-Client in der Google Cloud Console; Client-ID und Secret werden im Supabase-Dashboard unter Authentication → Providers → Google eingetragen.
- Benachrichtigungen: Alles, was rausgeht, landet zuerst im Postausgang `notifications` (je Person und Anlass nur einmal). Die Edge Function [`notify`](supabase/functions/notify) läuft alle 15 Minuten, plant die Donnerstags-Erinnerung und „Wettschluss in 1 Stunde“ ein und verschickt per Web Push. Wer kein Push-Abo hat, bekommt eine E-Mail über [Resend](https://resend.com), sobald im Admin-Bereich eine Absenderadresse steht und der Schlüssel `resend_api_key` im Vault liegt.
- Die VAPID-Schlüssel für Web Push erzeugt `notify` beim ersten Lauf selbst. Der private Teil liegt nur im Vault.
- [`supabase/tests/etappe4_rollback_test.sql`](supabase/tests/etappe4_rollback_test.sql) spielt Tippen, Abrechnen, Korrigieren, Annullieren und die Rechte einmal komplett gegen die echte Datenbank durch und bricht am Ende absichtlich ab, damit nichts gespeichert wird.

## Daten & Datenschutz

- Spieldaten kommen aus der öffentlichen, inoffiziellen REST-Schnittstelle von basketball-bund.net (TeamSL). Abgefragt wird **nur lesend**, über einen serverseitigen Job mit Cache, nie direkt aus dem Browser.
- Tippoff zeigt **keine Spieler- oder Schiedsrichternamen**, auch wenn die Schnittstelle sie liefert.
- Mitspielende erscheinen nur mit selbst gewähltem Spitznamen.

## Roadmap

- [x] **Etappe 0:** PWA-Gerüst, Design, Logo, Deploy
- [x] **Etappe 1:** Daten-Sync aus TeamSL (Spiele, Hallen, Tabellen, Verlegungen) per Cron, Spielübersicht in der App
- [x] **Etappe 2:** Wochenrunden mit Auto-Vorschlag, Admin-Bereich zum Tauschen, Würfeln und Entfernen, Anmeldung per E-Mail
- [x] **Etappe 3:** Einladungscode und Spitzname, Google-Login, Coins mit Buchungsjournal, Tipps, automatische Abrechnung, Rangliste
- [x] **Etappe 4:** Mitteilungen per Web Push (E-Mail als Ersatz), Donnerstags-Erinnerung, „Wettschluss in 1 Stunde“, Gewinn- und Erstattungs-Nachrichten, Einstellungen im Profil, Installations-Hinweis für iPhone und Android, Admin: Ergebnisse nachtragen, Spiele annullieren, Einstellungen
- [ ] **Livegang:** E-Mail-Versand über Resend, Google-Login, Test auf dem iPhone
- [ ] **Später:** weitere Wettarten (Punktedifferenz, Über/Unter), Spielerstatistiken

Den ausführlichen Plan mit Spielregeln und Datenmodell gibt es in [`docs/PLAN.md`](docs/PLAN.md).
