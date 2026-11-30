# Wettbüro · Post SV Nürnberg

Tippspiel mit Spiel-Coins auf ausgewählte Wochenendspiele des Post SV Nürnberg (U14 bis Herren/Damen).
Pro Wochenende 2–3 Spiele, getippt wird, wer gewinnt, ausgezahlt nach Pool-Quote mit Startpolster.
Coins sind reines Spielgeld und lassen sich weder kaufen noch eintauschen.

- Plan und Spielregeln: [docs/PLAN.md](docs/PLAN.md)
- Datenquelle: [docs/TEAMSL-API.md](docs/TEAMSL-API.md)

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | PWA: Vite + React + TypeScript, `vite-plugin-pwa`, Schrift Geist |
| `supabase/migrations/` | Datenbank-Schema, RLS, RPC-Funktionen (ab Etappe 1) |
| `supabase/functions/` | Edge Functions `sync` und `notify` (ab Etappe 1) |
| `supabase/tests/` | SQL-Tests (pgTAP) |

Backend: Supabase-Projekt **WettApp** (`heklnryzkcjtacwpmbwl`, Region `eu-west-1`) in der kostenlosen Organisation „WettApp“.

## Lokal starten

```powershell
cd web
npm install
npm run dev
```

Die App läuft dann auf http://localhost:5173. `web/.env` enthält nur öffentliche Werte (Projekt-URL und Publishable Key).
Geheime Schlüssel gehören nie in das Repo.

Weitere Befehle in `web/`:

- `npm run build`: Typprüfung + Produktions-Build nach `web/dist`
- `npm run lint`: oxlint
- `npm run icons`: PWA-Icons und Favicon aus `public/logo.svg` neu erzeugen

## Deploy

Vercel, Projekt-Root `web/`, Framework „Vite“. `web/vercel.json` leitet alle App-Routen auf `index.html` um.
