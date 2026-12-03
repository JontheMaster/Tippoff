# Plan: Tippoff – Wettbüro für Post SV Nürnberg (Spielgeld, PWA)

## Kontext
Eine kleine Gruppe (am Anfang ca. 5, später bis 20–30 Leute) tippt mit **Spiel-Coins** auf ausgewählte Spiele des Post SV Nürnberg (`clubId 1476`). Pro Wochenende stehen **2–3 Spiele** zur Wahl, nur ab **U14** bis Herren/Damen, keine Minis. Getippt wird **nur, wer gewinnt**, den Einsatz wählt jeder selbst. Ausgezahlt wird nach **Pool-Quote**. Die Quote muss auch mit 5 Leuten funktionieren. Als Admin legst du die Spiele fest: Die App schlägt sie automatisch vor, und du kannst jederzeit tauschen, neu würfeln oder selbst wählen.

Die Spieldaten kommen aus der inoffiziellen TeamSL-REST-API (`https://www.basketball-bund.net/rest`). Sie hat kein CORS, also braucht es einen Daten-Job auf einem Server. Der Ordner `C:\Users\somme\Code\Wettbuero` ist leer. Den Spielplan-Prototyp gibt es auf diesem Rechner nicht, die Logik für Kurznamen und Teams wird nach dem API-Dokument neu geschrieben.

**Rahmen:** Coins kann man nie kaufen und nie gegen Geld oder Preise tauschen, sonst wäre es Glücksspiel. Keine Spieler- oder Schiri-Namen in der App.

---

## 1. Architektur

```
TeamSL-API ──(pg_cron → Edge Function "sync")──► Supabase Postgres
                                                     ▲   (RLS + RPC-Funktionen)
                                                     │ supabase-js
                 PWA (Vite + React + TS) auf GitHub Pages ┘  → „Zum Home-Bildschirm“ auf dem iPhone
```

| Baustein | Wahl |
|---|---|
| Backend | **Supabase, Free-Organisation „WettApp“, Projekt „WettApp“** (`heklnryzkcjtacwpmbwl`, Region Irland `eu-west-1`). 0 €, keine Karte. |
| Login | Supabase Auth mit **E-Mail + Passwort, Google und Apple**. Nach der ersten Anmeldung (egal wie) folgt ein Onboarding mit Einladungscode und Spitzname. Erst dann wird ein Profil angelegt. Ohne Profil sperrt RLS alles. Google braucht einen kostenlosen OAuth-Client in der Google Cloud Console. **Apple braucht eine Mitgliedschaft im Apple Developer Program (99 $/Jahr)**. OAuth läuft per Redirect, nicht per Popup, weil Popups in der iPhone-PWA brechen. |
| E-Mails | Der Standard-Mailversand von Supabase schickt nur an Team-Mitglieder. Deshalb eigenes SMTP über einen kostenlosen Dienst (z. B. Brevo oder Resend) für Bestätigung und Passwort-Reset. Bis das steht: Bestätigungsmail aus, Passwort-Reset macht der Admin. |
| Daten-Job | Edge Function `sync` (TypeScript/Deno), angestoßen von `pg_cron` + `pg_net` |
| Spiellogik | **Postgres-Funktionen** (`place_bet`, `settle_match`, Admin-RPCs): atomar und nicht vom Browser manipulierbar. Auch die Quoten rechnet nur die DB (View), die App zeigt sie nur an. |
| Frontend | Vite + React + TypeScript + `vite-plugin-pwa` (Manifest, Icons, `apple-touch-icon`, `display: standalone`, Service Worker) |
| Hosting | **GitHub Pages** (öffentliches Repo `JontheMaster/Tippoff`), Deploy per GitHub Action bei jedem Push auf `main`. Adresse: `https://tippoff.jonathansommerer.me/` (Subdomain, CNAME bei Namecheap) |
| Repo | `web/`, `supabase/migrations/`, `supabase/functions/sync/`, `supabase/tests/` |

**Free-Tarif, Haken:** Nach 7 Tagen ohne Nutzung pausiert das Projekt (Saisonpause). Aufwecken geht per Klick im Dashboard. In der Saison ist durch Cron und wöchentliche Nutzung genug los.

**iPhone-PWA:** Die App startet ohne Browserleiste. Die Anmeldung im Home-Bildschirm-App ist getrennt von Safari, man meldet sich dort einmal an und bleibt eingeloggt. Ein Hinweis-Screen erklärt „Teilen → Zum Home-Bildschirm“. Web Push geht auf dem iPhone ab iOS 16.4, aber **nur in der installierten PWA**. Die Erlaubnis muss per Button-Tipp angefragt werden (siehe Abschnitt 3a).

---

## 2. Wettrunden: 2–3 Spiele pro Wochenende

**Kandidaten** für ein Wochenende (Fr 00:00 bis So 23:59, Europe/Berlin): Post-SV-Spiele mit `ligaData.akName ∈ {U14, U16, U18, U20, Senioren}`, nicht `abgesagt`/`verzicht`. Spiele mit `kickoffTime "00:00"` sind nur Kandidaten, solange noch Zeit ist, und sind erst wettbar, wenn die Uhrzeit feststeht.

**Automatischer Vorschlag:** Täglich legt ein Job Runden für die **nächsten 3 Wochenenden** an, sofern es sie noch nicht gibt. Ein Punktesystem wählt die Spiele:
- \+ Team war in den letzten 2 Runden nicht dran (Abwechslung)
- \+ unterschiedliche Altersklassen und Ligen innerhalb der Runde
- \+ spannend: Tabellenplätze nah beieinander (aus `/competition/table/id/{ligaId}`)
- \+ Heimspiel (man kann zuschauen)
- \+ Zufallsanteil
- Anzahl pro Runde: Einstellung (Standard 3, auch 2). Gibt es weniger Kandidaten, wird es entsprechend weniger, ohne Kandidaten fällt die Runde aus.

**Sichtbarkeit und Wettfenster:**
- In der App ist jede Runde schon vorher unter „Kommende Wochenenden“ mit ihren Spielen gelistet.
- Gewettet werden kann ab Montag 00:00 der Spielwoche, pro Spiel bis zum **Anwurf**.

**Admin-Aktionen pro Runde** (jederzeit bis zum Anwurf des betroffenen Spiels):
- **Neu würfeln:** ersetzt ein Spiel durch einen zufälligen anderen Kandidaten des Wochenendes.
- **Spiel wählen:** Liste aller Kandidaten des Wochenendes, eines davon auswählen.
- **Entfernen / Hinzufügen** (2 ↔ 3 Spiele).
- Gibt es auf das betroffene Spiel schon Wetten: **Warn-Dialog** „3 Wetten mit insgesamt 450 Coins werden erstattet. Fortfahren?“ Danach Erstattung über das Buchungsjournal, die Betroffenen sehen einen Hinweis in „Meine Wetten“.

**Sonderfälle**
- **Absage/Verzicht:** Spiel wird `void`, alle Einsätze zurück, der Admin sieht einen Hinweis und kann ersetzen.
- **Verlegung innerhalb des Wochenendes:** Wetten bleiben, Annahmeschluss = neuer Anwurf.
- **Verlegung aus dem Wochenende heraus:**
  - ohne Wetten → automatisch neu würfeln
  - mit Wetten → Wetten bleiben bis zum neuen Termin gültig, der Admin bekommt einen Hinweis.

---

## 3. Wette und Pool-Quote

- Eine Wette pro Person und Spiel: **Team wählen + Coins**. Bis zum Anwurf änderbar oder stornierbar.
- **Startpolster gegen kleine Gruppen:** Das „Haus“ legt virtuell **S = 100 Coins auf jede Seite** (Einstellung).
  `Quote(Team X) = (Einsätze gesamt + 2·S) / (Einsätze auf X + S)` · Auszahlung = `Einsatz × Quote`, abgerundet.
- Beispiele mit S = 100:
  | Lage | Quote Team A | Quote Team B |
  |---|---|---|
  | noch keine Wetten | 2,00 | 2,00 |
  | 4 × 100 auf A, 1 × 100 auf B | 1,40 | 3,50 |
  | alle 5 × 100 auf A | 1,17 | 7,00 |
  | 20 Leute, 1.400 auf A, 600 auf B | 1,47 | 3,14 |
- Effekt: Ein Gewinner bekommt **immer mehr zurück als gesetzt**, auch wenn alle dasselbe tippen. Mit wachsender Gruppe fällt das Polster kaum noch ins Gewicht und es wird ein echter Pool. Das Haus „zahlt“ höchstens S pro Spiel. Bei Spielgeld ist das egal.
- Die App zeigt die **aktuelle** Quote mit dem Hinweis „endgültig zum Anwurf“. Wer auf wen gesetzt hat, sehen die anderen **erst ab Anwurf** (per RLS erzwungen). Vorher sieht man nur Topf und Quote.
- Abrechnung, sobald `result` da ist. Basketball kennt kein Unentschieden. Ändert sich das Ergebnis nachträglich, wird storniert und neu gebucht. Fehlt das Ergebnis 72 h nach Anwurf, kann der Admin es eintragen oder das Spiel annullieren.

**Coins**
- Start 1.000. Jeden Montag +100. Wer unter 50 fällt, wird montags auf 50 aufgefüllt.
- Mindesteinsatz 10, maximal das eigene Guthaben.
- Rangliste: Saison (Coins gesamt) und „Tipper des Wochenendes“ (Gewinn der Runde). Neue Saison = optionaler Reset im Admin.

---

## 3a. Erinnerung am Donnerstag

- **Wann:** jeden Donnerstag um 18:00 (Europe/Berlin). Die Uhrzeit ist eine Einstellung.
- **Wer:** alle, die in der aktuellen Runde noch **mindestens ein wettbares Spiel ohne Tipp** haben. Spiele mit schon erfolgtem Anwurf zählen nicht mehr.
  Text z. B.: „Noch 2 von 3 Spielen offen – Wettschluss ist der Anwurf. Jetzt tippen!“ Ein Tipp öffnet direkt „Dieses Wochenende“.
- Wer schon alles getippt hat, bekommt nichts. Gibt es diese Woche keine Runde, wird nichts verschickt.
- **Kanal:**
  1. **Web Push** (Standard): VAPID-Schlüssel, Service Worker mit `push`- und `notificationclick`-Handler. In der App gibt es einen Button „Erinnerungen aktivieren“. Auf dem iPhone geht das nur in der installierten PWA und nur per Tipp.
  2. **E-Mail als Fallback** über das eigene SMTP: für alle ohne gültiges Push-Abo, also nicht installiert, Erlaubnis verweigert oder Abo abgelaufen.
- **Abschalten:** Schalter im Profil („Donnerstags-Erinnerung“ an/aus, Kanal Push/E-Mail).
- **Technik:**
  - Edge Function `notify` mit Web-Push-Bibliothek (`npm:web-push`). Die VAPID-Keys liegen als Function-Secrets.
  - `pg_cron` läuft in UTC. Deshalb startet der Job donnerstags um 16:00 **und** 17:00 UTC. Die Function verschickt nur, wenn es in Berlin gerade 18 Uhr ist. So stimmt die Uhrzeit in Sommer- und Winterzeit.
  - Ein Protokoll (`notifications_log`, eindeutig je Nutzer + Runde + Art) verhindert doppelte Erinnerungen.
  - Abos, die mit 404/410 abgelehnt werden, werden gelöscht. Beim nächsten Mal greift dann die E-Mail.
- Später lassen sich auf derselben Grundlage weitere Benachrichtigungen bauen: „Wettschluss in 1 h“, „Du hast 230 Coins gewonnen“, „Admin hat ein Spiel getauscht, dein Einsatz wurde erstattet“.

---

## 4. Datenmodell (Postgres)

- `profiles(id → auth.users, nickname unique, is_admin)` · `invite_codes(code, uses_left)` · `settings(key, value)` (S, Spiele pro Runde, Start-/Wochen-Coins)
- `teams(team_permanent_id PK, short_name, ak, geschlecht, main_liga_id)`: Kurznamen nach Vereinsregel (`U16m1`, `Herren 1`)
- `matches(match_id PK, liga_id, kickoff_at timestamptz, home_*, guest_*, post_side, venue jsonb, result_home, result_guest, status, raw jsonb, synced_at)` · `match_history` für Verlegungen
- `league_tables(liga_id, team_permanent_id, rang, s, n, synced_at)` für den Spannungs-Score
- `rounds(id, weekend_start date unique, status 'upcoming'|'open'|'settled')`
- `round_games(round_id, slot, match_id, picked_by 'auto'|'admin', active, replaced_at)`
- `bets(id, user_id, match_id, round_id, side 'home'|'guest', stake, payout, status 'open'|'won'|'lost'|'refunded', unique(user_id, match_id))`
- `ledger(user_id, amount, reason 'start'|'weekly'|'bet'|'payout'|'refund'|'correction', ref_id, created_at)` → Guthaben = Summe (View `balances`)
- View `pool_quotes(match_id, stake_home, stake_guest, quote_home, quote_guest)`
- `push_subscriptions(id, user_id, endpoint unique, p256dh, auth, user_agent, created_at)` · `profiles.reminder_enabled`, `profiles.reminder_channel 'push'|'email'`
- `notifications_log(user_id, round_id, kind 'thursday_reminder', channel, sent_at, unique(user_id, round_id, kind))`

**RPCs:**
- Nutzer: `register_with_code`, `place_bet`, `cancel_bet`
- Admin: `admin_reroll`, `admin_set_game`, `admin_remove_game`, `admin_add_game`, `admin_set_result`, `admin_void`, `admin_create_invite`. Prüfen `is_admin`. Bei vorhandenen Wetten geben sie zuerst eine Vorschau mit Anzahl und Coins zurück (für den Warn-Dialog) und brauchen `confirm = true`.
- Intern: `settle_match`, `build_rounds`, `weekly_allowance`

**RLS:** Spiele, Runden, Quoten und Rangliste sind für alle Eingeloggten lesbar. Fremde `bets` erst ab `kickoff_at <= now()`. Schreiben geht nur über die RPCs.

---

## 5. Cron-Jobs (pg_cron)

| Job | Takt | Aufgabe |
|---|---|---|
| `sync` | Fr–So alle 15 Min, sonst stündlich | `actualmatches?justHome=false&rangeDays=28` → `matches` upserten, Verlegungen erkennen. Halle per `matchInfo` nur für Rundenspiele, 24 h gecacht, nur `spielfeld`. Danach `settle_match` für Spiele mit neuem Ergebnis. `status == "0"` prüfen. |
| `tables` | täglich | Tabellen der Ligen aller Kandidaten |
| `build_rounds` | täglich | Runden für die nächsten 3 Wochenenden anlegen bzw. nach Verlegungen auffüllen |
| `weekly_allowance` | Mo 00:05 | +100 Coins, Mindest-Auffüllung |
| `notify` (Erinnerung) | Do 16:00 + 17:00 UTC | Function prüft auf 18 Uhr Berliner Zeit und erinnert alle mit offenen Spielen (Push, sonst E-Mail) |

---

## 6. Oberfläche

1. **Registrieren / Login:** Buttons „Mit Google“, „Mit Apple“ und darunter E-Mail + Passwort. Beim ersten Mal folgt das **Onboarding** mit Einladungscode und Spitzname.
2. **Dieses Wochenende** (Start-Screen): 2–3 große Spielkarten mit beiden Teams, Tag/Uhrzeit, Halle, Liga/Altersklasse, Live-Quoten, Topf und dem eigenen Tipp. Ab Anwurf ist sichtbar, wer was gesetzt hat. Danach Ergebnis und Gewinn.
3. **Wett-Sheet:** Team antippen, Einsatz per Regler + Schnellbuttons (10 / 50 / 100 / Hälfte), „möglicher Gewinn bei aktueller Quote“.
4. **Kommende Wochenenden:** Vorschau der nächsten Runden (noch nicht wettbar).
5. **Meine Wetten** + Buchungsverlauf · **Rangliste** (Saison / Wochenende).
6. **Admin:**
   - Runden je Wochenende, pro Spiel die Buttons „Neu würfeln“, „Spiel wählen“ und „Entfernen“, mit Warn-Dialog bei vorhandenen Wetten
   - Ergebnis eintragen oder annullieren
   - Einladungscodes
   - Einstellungen (S, Spiele pro Runde, Coins)
7. **Installationshinweis** für iPhone/Android beim ersten Öffnen im Browser. Danach in der installierten App: „Erinnerungen aktivieren“.
8. **Profil:** Spitzname, Donnerstags-Erinnerung an/aus, Kanal, Abmelden.

---

## 7. Etappen

| Etappe | Inhalt |
|---|---|
| 0 · Setup | Free-Org + Projekt, Repo, Vite-PWA-Gerüst, GitHub-Pages-Deploy |
| 1 · Daten | `sync`, `teams`/`matches`, Kandidatenliste im Admin |
| 2 · Runden | `build_rounds` mit Auto-Vorschlag, Admin-Tauschen inkl. Warnung, Anzeige „Dieses / Kommende Wochenenden“ |
| 3 · Wetten | Registrierung mit Code, Ledger, `place_bet`, Quoten-View, `settle_match`, Rangliste → **erste nutzbare Version für die 5 Leute** |
| 4 · Feinschliff | SMTP, PWA-Icons/Install-Hinweis, **Donnerstags-Erinnerung (Push + E-Mail)**, Verlegungs- und Absage-Fälle, Wochen-Coins |
| Später | weitere Wettarten (Differenz, Über/Unter), Spielerwetten. Für Spielerwetten braucht es geregelte Daten von NBN23/DBB, keine privaten Schnittstellen nachbauen, und Datenschutz bei Minderjährigen beachten. |

### Stand (3. Dezember 2026)

Etappen 0 bis 4 sind umgesetzt. „Wettschluss in 1 h“ sowie die Nachrichten zu Gewinn, Verlust und Erstattung sind schon in Etappe 4 mit eingebaut.

Abweichungen vom ursprünglichen Plan:
- Statt `notifications_log` gibt es einen Postausgang `notifications`. Jede Nachricht hat einen Bezug (`ref`) und geht je Person nur einmal raus. `notify` läuft alle 15 Minuten statt nur donnerstags.
- E-Mails gehen über Resend: für Erinnerungen per API, für Bestätigungsmails per SMTP. Die Absenderadresse wird im Admin-Bereich eingestellt, der API-Schlüssel liegt im Vault (`resend_api_key`).
- Von Hand eingetragene Ergebnisse überschreibt der Sync nicht. Ein offizielles Ergebnis aus TeamSL gewinnt aber und wird neu abgerechnet. Annullierte Spiele bleiben erstattet.
- Statt pgTAP gegen eine lokale Supabase gibt es einen Rollback-Test gegen die echte Datenbank (`supabase/tests/etappe4_rollback_test.sql`).

Offen für den Livegang:
- Resend-Konto mit bestätigter Domain, Schlüssel im Vault, SMTP in Supabase Auth
- Google-OAuth-Client
- Test der Push-Nachrichten auf dem iPhone (installierte PWA)

---

## 8. Prüfung

- **SQL-Tests** (`supabase test db`, pgTAP) gegen die lokale Supabase (`supabase start`):
  - Quoten-Formel mit den Beispielen oben
  - Wette nach Anwurf, mit zu wenig Guthaben oder auf ein Spiel außerhalb der Runde wird abgelehnt
  - Tausch mit Wetten erstattet korrekt
  - Absage → Erstattung, Ergebniskorrektur → Neuabrechnung
  - RLS versteckt fremde Wetten bis zum Anwurf
  - Erinnerungs-Auswahl: Wer alles getippt hat oder die Erinnerung abgeschaltet hat, wird nicht erinnert. Spiele nach Anwurf zählen nicht. Ein zweiter Lauf verschickt nichts doppelt.
- **Push-Test:** `notify` mit erzwungener Uhrzeit von Hand auslösen. Die Nachricht muss auf dem iPhone (installierte PWA) und in Chrome am Rechner ankommen, der Tipp darauf öffnet „Dieses Wochenende“.
- **Fixtures:** echte API-Antworten einmal speichern, `sync` und `build_rounds` damit offline testen (Verlegung, Absage, Minis werden ausgefiltert, `00:00`-Uhrzeit).
- **End-to-End:** App lokal starten, 3 Test-Nutzer setzen unterschiedlich, als Admin ein Spiel tauschen (Warnung erscheint, Erstattung kommt an), Ergebnis eintragen und Guthaben und Rangliste prüfen. Danach die PWA auf dem iPhone installieren und ein echtes Wochenende mitlaufen lassen.
