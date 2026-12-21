# Sundog

A cozy pixel sky for Gympie and Cashmere. Installable web app (PWA), Convex backend. Private and ad-free (Open-Meteo and RainViewer free tiers are non-commercial).

Plan: *Sundog plan v3*. Mockups: https://claude.ai/artifact/451xvkSaPAnYFs4t2AcMEd

## Run it

```
npm install
npm run dev        # site, forecast-only (Open-Meteo straight from the browser)
npm run build      # typecheck + production build + service worker
```

## Add the backend (build step 2)

```
npx convex dev     # logs in, creates the project, writes .env.local, generates convex/_generated
npx convex run sky:seedPlaces
```

`convex/` holds the tables, the 15-minute forecast cron and a stub for the satellite worker's HTTP endpoint. It cannot typecheck until `convex dev` has generated `_generated/`.

## Layout

- `src/` site (React, Vite). Tabs: Sky, Night, Rain, Together, Log. Sky, Night and Rain are wired up.
- `public/` brand kit icons, manifest, self-hosted fonts (Nunito, Silkscreen).
- `brand/` icon generator and head snippet from the brand kit.
- `convex/` schema, crons, HTTP.

## Build order (plan v3)

1. Backtest cloud nowcast (gate)
2. Convex skeleton, fonts, manifest, hosting  <- here
3. Pixel sky home page
4. Night page
5. Rain and day page
6. Pairing, push, Together
7. Worker and satellite layer
8. Look up alerts, rainbow chance, satellite passes, meteors, Sky log
9. Brand polish, offline, Shortcuts JSON

Weather data by Open-Meteo.com (CC BY 4.0).
