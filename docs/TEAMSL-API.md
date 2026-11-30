# TeamSL / basketball-bund.net REST-API (Kurzreferenz)

> Stand: Oktober/November 2026, aus dem Spielplan-Prototyp für den Post SV Nürnberg.
> ✅ = selbst abgefragt · ⚠️ = nur aus fremdem Code bekannt (bbb-ics-generator).

## Grundlagen
- Basis-URL: `https://www.basketball-bund.net/rest`
- Kein API-Key, kein Login für öffentliche Spieldaten; `User-Agent` setzen.
- Inoffiziell, kann sich ohne Ankündigung ändern. Nutzung mit dem BBV abgestimmt, **nur lesen**.
- **Kein CORS** → nie aus dem Browser abfragen, immer über Server/Daten-Job.
- Antwort-Hülle: `{ timestamp, status: "0"|"-1", message, data, version, ... }`.
  Fehler kommen oft mit HTTP 200 und `status: "-1"` → immer `status` prüfen.

## Endpunkte
| Zweck | Aufruf | Hinweise |
|---|---|---|
| Spiele eines Vereins ✅ | `GET /club/id/{clubId}/actualmatches?justHome=false&rangeDays=150` | `rangeDays` = Tage in die Zukunft, dazu ca. 4 Wochen zurück. `data.matches[]` inkl. `ligaData`. Post SV = `1476` |
| Ligaspielplan ✅ | `GET /competition/spielplan/id/{ligaId}` | ganze Saison, `ligaData` je Spiel = `null` |
| Tabelle ✅ | `GET /competition/table/id/{ligaId}` | `data.tabelle.entries[]` mit `rang, team{teamPermanentId,…}, anzspiele, s, n, koerbe, gegenKoerbe, korbdiff`. `anzVerlustpunkte` nicht verwenden (immer 0) |
| Spieldetails ✅ | `GET /match/id/{matchId}/matchInfo` | Halle nur hier: `matchInfo.spielfeld {id, bezeichnung, strasse, plz, ort}`. Enthält auch Schiri-/Spielernamen → **nicht anzeigen**. ~2 von 135 ohne `spielfeld`. 24 h cachen, max. 6 parallel |
| Ligen suchen ✅ | `POST /wam/data` mit `{ token:0, verbandIds:[2], gebietIds:["3_"], ligatypIds:[], akgGeschlechtIds:[], altersklasseIds:[], spielklasseIds:[], sortBy:0 }` | nur erste Seite (10 Ligen) |
| Team-Spiele ⚠️ | `GET /team/id/{teamId}/matches` | ungetestet |

## Spiel-Objekt (Auszug)
```json
{
  "ligaData": { "ligaId": 53709, "liganame": "MFR Bezirksoberliga Herren", "akName": "Senioren",
                "geschlecht": "männlich", "skName": "Bezirksoberliga", "bezirkName": "Mittelfranken" },
  "matchId": 2869768, "matchDay": 1, "matchNo": 300,
  "kickoffDate": "2026-09-26", "kickoffTime": "11:00",
  "homeTeam":  { "teamPermanentId": 266864, "seasonTeamId": 445660, "teamname": "ESV Flügelrad Nürnberg 1",
                 "teamnameSmall": "ESVH1", "clubId": 1727, "verzicht": false },
  "guestTeam": { "...": "..." },
  "result": "74:66", "ergebnisbestaetigt": false, "verzicht": false, "abgesagt": false
}
```

## Eigenheiten
- **Team-ID:** `teamPermanentId` ist über Liga, Pokal und Vorbereitung gleich. `seasonTeamId` gilt nur je Liga.
- **Teamnamen sind nicht eindeutig.** Kurzname = Altersklasse + m/w aus der Liga + Zahl hinter dem Vereinsnamen (keine Zahl = 1). Gemischte Ligen zählen als m, ein `(w)` im Namen wird angehängt → `U16m1`, `U12w2`, `U12m4 (w)`. Senioren → `Herren 1`, `Damen 2`. Hauptliga = Liga mit den meisten Spielen, Pokal und Vorbereitung nachrangig.
- `kickoffTime "00:00"` = Uhrzeit noch nicht angesetzt. Datum und Zeit sind Europe/Berlin ohne Zeitzone.
- **Keine Live-Stände, keine Verlegungshistorie, keine Hallenteile.** Verlegungen erkennt man nur durch Vergleich je `matchId`.
- Ergebnis: `result == null` nach Spielende = offene Eintragung. `result` gesetzt + `ergebnisbestaetigt == false` = eingetragen, aber nicht bestätigt.
- Absage: `abgesagt` / `verzicht` (auch je Team).
- **Nicht tun:** schreiben, Logins automatisieren, private DBB.Scores-/NBN23-Schnittstellen nachbauen.
