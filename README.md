# Milz Sentry v2 — Real-Time Situational Awareness Command Center

Milz Sentry v2 is a private, invite-only, map-first intelligence dashboard designed for small teams (~5 analysts). Every intelligence domain is a toggleable map layer backed by normalized ingestion workers, severity scoring, live Server-Sent Events (SSE), watchlist alerting, and a 24-hour executive brief.

---

## Architecture Overview

- **Frontend:** React 19 + TypeScript + Vite, MapLibre GL + deck.gl (`@deck.gl/mapbox` / `ScatterplotLayer`), Tailwind CSS, Recharts, Zustand, Firebase Client SDK (Google Auth + Firestore).
- **Backend:** Node.js + Express (`server.ts`) + standalone background worker runner (`worker.ts`), SQLite (`node:sqlite`) event/health/cache store with `dedupe_key` upsert & update timelines, SSE (`/api/stream`), and Firebase ID token verification.
- **Auth & Access Control:** Invite-only Google authentication via Firebase Auth (`mmzzdevs@gmail.com` bootstrap admin + `INVITED_EMAILS` / Admin UI invites) protected by hardened Firestore security rules (`firestore.rules`).

---

## Local Development

```bash
npm install
cp .env.example .env
# Populate desired API keys and ADMIN_EMAIL / INVITED_EMAILS
npm run dev
```

Run tests & checks:
```bash
npm test          # Vitest suite (severity scoring, DB dedupe upsert, normalize() payloads, lookup & rules)
npm run lint      # TypeScript typecheck
npm run lint:rules # ESLint validation of firestore.rules
npm run build     # Production client + server bundle
```

---

## Render Deployment (`render.yaml`)

`render.yaml` provisions two services backed by a shared persistent disk (`/var/data/milz-sentry.db`):
1. **`milz-sentry-v2-web`**: `npm run build` / `npm start` (`RUN_EMBEDDED_WORKERS=false`) serving the dashboard, REST APIs, and SSE `/stream`.
2. **`milz-sentry-v2-worker`**: `npm run build` / `npm run worker` running all Phase 1–7 scheduled ingestion workers, Telegram alerts, and the 24-hour Gemini Daily Brief job (`GEMINI_API_KEY` + `GEMINI_MODEL=gemini-4-hydrogen`).

*(For single-instance deployments such as AI Studio or single Render web service, leave `RUN_EMBEDDED_WORKERS=true`.)*

---

## API Keys & Developer Portals

All non-keyed public feeds (USGS, EMSC, GDACS, NASA EONET, NWS, Open-Meteo, RainViewer, `adsb.lol`/`airplanes.live`, GDELT, IFRC GO v2, ReliefWeb RSS, OFAC, Frankfurter, CoinGecko, public FRED CSV, WHO/CDC/ECDC/disease.sh/openFDA/PubMed/ClinicalTrials, CISA KEV, ransomware trackers, RDAP/crt.sh/Shodan InternetDB/urlscan, DOT 511/Explore.org) run with zero keys. Add keys below to unlock gated feeds, AI synthesis, and alert delivery:

| Env Var(s) | Service / Feature | Registration / API Portal | Required vs Optional |
|---|---|---|---|
| `GEMINI_API_KEY` | Gemini Daily Briefs & Tactical Chat | https://aistudio.google.com/apikey | Required for AI daily briefs & `/api/chat` |
| `WHATSAPP_DEFAULT_CHAT_ID` / `WHATSAPP_SESSION_ID` | Watchlist Alerts via WhatsApp (`@open-wa/wa-automate`) | https://github.com/open-wa/wa-automate-nodejs | Optional (WhatsApp Web automated multi-device session; paused on Telegram for now) |
| `NASA_FIRMS_API_KEY` | NASA FIRMS Active Wildfire Hotspots | https://firms.modaps.eosdis.nasa.gov/api/area/ | Optional (EONET wildfire events run without key) |
| `VESSELAPI_API_KEY` | VesselAPI Live Maritime Vessels | https://vesselapi.com/ | Required for live AIS vessel tracking |
| `GFW_API_KEY` | Global Fishing Watch Vessel Enrichment | https://globalfishingwatch.org/our-apis/ | Optional enrichment |
| `GDELT_CLOUD_API_KEY` | GDELT Cloud Coded Conflict Events | https://gdeltcloud.com/ | Optional (falls back to public GDELT GeoJSON) |
| `CRISISNET_API_URL` / `CRISISNET_API_KEY` | Self-Hosted Ushahidi CrisisNET | https://github.com/ushahidi/crisisnet | Optional (hosted CrisisNET shut down in 2018; falls back to live IFRC GO v2 + ReliefWeb RSS) |
| `UCDP_API_TOKEN` | Uppsala UCDP Armed Conflict API | https://ucdp.uu.se/apidocs/ | Optional (`x-ucdp-access-token` required by UCDP) |
| `OPENSANCTIONS_API_KEY` | OpenSanctions API Matching | https://www.opensanctions.org/api/ | Optional (OFAC SDN bulk feed runs without key) |
| `FRED_API_KEY` | St. Louis Fed FRED JSON API | https://fred.stlouisfed.org/docs/api/api_key.html | Optional (falls back to public `fredgraph.csv`) |
| `FINNHUB_API_KEY` / `TWELVE_DATA_API_KEY` | Live Equities & Index Quotes | https://finnhub.io/register · https://twelvedata.com/apikey | Required for live stock quotes (`VIX`/equities) |
| `NVD_API_KEY` | NIST National Vulnerability Database | https://nvd.nist.gov/developers/request-an-api-key | Optional (increases NVD rate limits) |
| `URLHAUS_AUTH_KEY` | abuse.ch URLhaus Threat Feed | https://auth.abuse.ch/ | Optional (recommended by abuse.ch) |
| `HIBP_API_KEY` | Have I Been Pwned Breach Lookup | https://haveibeenpwned.com/API/Key | Optional (required if `OSINTCAT_API_KEY` not set for email checks) |
| `OSINTCAT_API_KEY` | OsintCat Reverse IP, DNS, Phone & Scoped Breach API | https://www.osintcat.net/account/developer | Optional (unlocks OsintCat reverse IP/DNS, phone carrier, and scoped breach queries; account/daily plan allowance applies) |
| `VIRUSTOTAL_API_KEY` | VirusTotal IP/Domain/URL Enrichment | https://www.virustotal.com/gui/join-us | Optional (RDAP, crt.sh, Shodan, urlscan, PTR run free) |
| `NUMVERIFY_API_KEY` | Numverify Phone Carrier Validation | https://numverify.com/ | Optional fallback if `OSINTCAT_API_KEY` not set |
| `WEBCAM_API_KEY` | Windy Webcams v3 Live Feeds | https://api.windy.com/webcams | Optional (Caltrans 511 & Explore.org run free) |
| `NEWS_API_KEY` | NewsAPI Location Search Headlines | https://newsapi.org/register | Optional (location search pin news fallback) |

---

## Data Sources Reference Table

| Phase | Source | Endpoint / URL | Key Needed | Rate Limit / Caching | License / Usage Notes |
|---|---|---|---|---|---|
| **1** | **USGS Earthquakes** | `https://earthquake.usgs.gov/fdsnws/event/1/query` | None | Polled every 2m | US Gov Public Domain |
| **1** | **EMSC Seismic Portal** | `https://www.seismicportal.eu/fdsnws/event/1/query` | None | Polled every 3m | Open scientific seismic feed (attribution recommended) |
| **1** | **GDACS** | `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH` | None | Polled every 5m | UN/EC open humanitarian disaster alerts |
| **1** | **NASA EONET** | `https://eonet.gsfc.nasa.gov/api/v3/events` | None | Polled every 5m | NASA Open Data |
| **1** | **NASA FIRMS** | `https://firms.modaps.eosdis.nasa.gov/api/area/csv/...` | `NASA_FIRMS_API_KEY` | Polled every 5m | NASA Earthdata free MAP_KEY; non-commercial/research attribution |
| **1** | **NWS Alerts** | `https://api.weather.gov/alerts/active` | None (`User-Agent`) | Polled every 4m | US Gov Public Domain |
| **1** | **Open-Meteo** | `https://api.open-meteo.com/v1/forecast` | None (free tier) | Polled every 10m | **CC BY 4.0 (Non-commercial free tier; paid license required for commercial use)** |
| **1** | **RainViewer** | `https://api.rainviewer.com/public/weather-maps.json` | None | Polled every 5m | **Free tier strictly non-commercial / personal & internal dev; commercial license required otherwise** |
| **2** | **OpenSky Network** | `https://opensky-network.org/api/states/all` | Optional | Polled every 2m + 45s viewport cache | **Non-commercial research/personal use only on free tier** |
| **2** | **adsb.lol / airplanes.live** | `https://api.adsb.lol/v2/mil` / `api.airplanes.live` | None | Fallback + 45s min interval | Open community ADS-B (check commercial terms for redistribution) |
| **2** | **VesselAPI** | `https://api.vesselapi.com/v1/location/vessels/bounding-box` | `VESSELAPI_API_KEY` | Polled every 3m across chokepoints | Rate-limited per account tier |
| **2** | **Global Fishing Watch** | `https://gateway.api.globalfishingwatch.org/v3/vessels/search` | `GFW_API_KEY` (optional) | Enriched per cycle | CC BY-SA 4.0 / non-commercial terms vary |
| **3** | **GDELT Cloud / v2** | `https://gdeltcloud.com/api/v2/events` / `api.gdeltproject.org` | Optional `GDELT_CLOUD_API_KEY` | Polled every 5m | Open data with attribution |
| **3** | **CrisisNET / IFRC GO / ReliefWeb RSS** | `CRISISNET_API_URL/item` · `goadmin.ifrc.org/api/v2/event/` · `reliefweb.int/disasters/rss.xml` | Optional `CRISISNET_API_URL` | Polled every 15m | Self-hosted CrisisNET (`ushahidi/crisisnet`) + open IFRC GO & UN OCHA RSS feeds |
| **3** | **UCDP** | `https://ucdpapi.pcr.uu.se/api/gedevents/24.1` | Optional `UCDP_API_TOKEN` | Polled every 30m | Academic open access (Uppsala University, cite UCDP) |
| **3** | **OFAC & OpenSanctions** | `https://data.opensanctions.org/datasets/latest/us_ofac_sdn/` / `api.opensanctions.org` | Optional `OPENSANCTIONS_API_KEY` | Polled every 30m | OFAC is Public Domain; **OpenSanctions data/API requires commercial license for commercial use** |
| **4** | **FRED** | `https://api.stlouisfed.org/fred/series/observations` / CSV | Optional `FRED_API_KEY` | Polled every 30m | St. Louis Fed terms (respect series copyright notices) |
| **4** | **Frankfurter (ECB)** | `https://api.frankfurter.app/latest` | None | Polled every 15m | MIT / ECB reference rates |
| **4** | **CoinGecko** | `https://api.coingecko.com/api/v3/coins/markets` | None (Demo/free) | Polled every 3m (90s min interval) | CoinGecko free tier rate-limited (~10-30 req/min); attribution required |
| **4** | **Finnhub / Twelve Data** | `https://finnhub.io/api/v1/quote` / `api.twelvedata.com` | `FINNHUB_API_KEY` or `TWELVE_DATA_API_KEY` | Polled every 5m | **Free tiers restricted to personal/non-commercial display** |
| **5** | **WHO DON** | `https://www.who.int/api/news/diseaseoutbreaknews` | None | Polled every 30m | WHO public health data |
| **5** | **disease.sh** | `https://disease.sh/v3/covid-19/countries` | None | Polled every 30m | GPL-3.0 / Open data |
| **5** | **CDC & ECDC** | `tools.cdc.gov/api/v2/...` & `ecdc.europa.eu/.../feed` | None | Polled every 30m | US Public Domain / ECDC open access |
| **5** | **PubMed & ClinicalTrials.gov** | `eutils.ncbi.nlm.nih.gov` & `clinicaltrials.gov/api/v2/studies` | None | Polled every 60m | US NLM Public Domain (<= 3 req/s without NCBI key) |
| **5** | **openFDA** | `https://api.fda.gov/drug/enforcement.json` | None | Polled every 30m | US FDA Public Domain (240 req/min unauthenticated) |
| **6** | **CISA KEV** | `https://www.cisa.gov/.../known_exploited_vulnerabilities.json` | None | Polled every 15m | US Gov Public Domain |
| **6** | **NVD** | `https://services.nvd.nist.gov/rest/json/cves/2.0` | Optional `NVD_API_KEY` | Polled every 20m | US NIST Public Domain (5 req / 30s without key) |
| **6** | **Ransomware Tracker** | `https://ransomware.ninja/api/ransomware/victims` / `ransomlook.io` | None | Polled every 20m | Open threat-intel aggregator |
| **6** | **abuse.ch URLhaus** | `https://urlhaus-api.abuse.ch/v1/urls/recent/limit/25/` | Optional `URLHAUS_AUTH_KEY` | Polled every 15m | CC0 public threat feed |
| **6** | **Security RSS** | BleepingComputer, Krebs on Security, The Record | None | Polled every 20m | Editorial feeds (link out to original articles) |
| **6** | **HIBP** | `https://haveibeenpwned.com/api/v3/breaches` | `HIBP_API_KEY` (for email checks only) | Public list 20m; on-demand check | **CC BY 4.0; API key paid for account/domain email queries** |
| **7** | **Infra & Reverse Lookup** | `osintcat.net/api` (`ip`, `dns-resolver`, `breach`), PTR DNS, `rdap.org`, `crt.sh`, `internetdb.shodan.io`, `urlscan.io`, VirusTotal | Optional `OSINTCAT_API_KEY` / `VIRUSTOTAL_API_KEY` | On-demand user query | **OsintCat has plan/pay-per-lookup quotas; VirusTotal free tier non-commercial; raw passwords & personal linked profiles stripped** |
| **7** | **Phone Validation** | OsintCat `/api/phone-osint` or Numverify | `OSINTCAT_API_KEY` or `NUMVERIFY_API_KEY` | On-demand | Carrier/line-type validation only (personal accounts stripped) |
| **7** | **Public Cams** | Windy Webcams v3, Caltrans DOT 511, Explore.org, USGS YouTube | Optional `WEBCAM_API_KEY` | Polled every 20m | Official public camera feeds only |
