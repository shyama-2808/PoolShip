# System architecture

PoolShip lets small businesses shipping goods along similar routes share one truck and split
the cost. This document explains how the system is built: the parts, how they talk, and
where each feature lives in the code.

---

## 1. Overview

```
┌──────────────────────────────────────────────────────────────────────────┐
│                        Browser (Next.js website)                         │
│  Pages: /, /login, /shipper, /transporter, /tracking, /invoice,          │
│         /profile, /admin, /carbon-savings, /engine                       │
│                                                                          │
│  lib/store.ts ── live mode ──▶ REST (JSON, Bearer token)                 │
│        │                                                                 │
│        └─ offline mode ──▶ lib/offlineStore.ts (localStorage, same rules)│
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ HTTP :8000  /api/v1/...
┌───────────────────────────────▼──────────────────────────────────────────┐
│                        FastAPI backend (Python)                          │
│                                                                          │
│  api/v1/endpoints/                                                       │
│   auth · portal · shipments · trucks · pools · tracking · recurring      │
│   analytics · engine                                                     │
│        │                     │                                           │
│        │ deps.py (JWT, roles)│                                           │
│        ▼                     ▼                                           │
│  services/  ← the logistics engine (pure Python, no DB access)           │
│   route_matching · capacity_optimizer · compatibility_rules              │
│   cost_splitter · carbon_calculator · route_optimizer · return_trip      │
│   dynamic_pricing · delay_predictor · recurring · hub_routing            │
│   ui_views · notifier · demo_seed                                        │
│        │                                                                 │
│  models/ (SQLAlchemy async ORM)                                          │
└────────┬──────────────────────────────────────────────┬──────────────────┘
         │                                              │ optional HTTPS
┌────────▼─────────────────────────┐       ┌────────────▼───────────────────┐
│ Database                          │       │ External free services         │
│  SQLite file backend/poolship.db  │       │  OSRM road routing             │
│  (default)                        │       │  OpenStreetMap tiles (browser) │
│  or PostgreSQL + PostGIS (Docker) │       │  OSM place search (browser)    │
└──────────────────────────────────┘       └────────────────────────────────┘
```

---

## 2. Tech stack

| Layer | Technology | Why |
|---|---|---|
| Website | Next.js 14 (App Router), React 18, TypeScript | Fast multi-page UI for three roles |
| Styling | Tailwind CSS, lucide-react icons | Quick, consistent styling |
| Maps | Leaflet + OpenStreetMap tiles | Free, no API key |
| API | FastAPI, Pydantic v2, Uvicorn | Typed requests, automatic Swagger docs, async |
| ORM | SQLAlchemy 2 (async) | Same code for SQLite and PostgreSQL |
| Database | SQLite via `aiosqlite` (default), PostgreSQL + PostGIS via `asyncpg` (Docker) | No setup for the demo; a real server for production |
| Auth | JWT (`python-jose`, HS256), bcrypt (`passlib`) | Stateless login tokens, hashed passwords |
| Routing | OSRM public API through `httpx`, with offline fallback | Real road km when online |
| Tests | pytest, pytest-asyncio | Engine maths and API rules |

---

## 3. Backend layers

### 3.1 API layer (`app/api/v1/endpoints/`)

| Router | Prefix | Purpose |
|---|---|---|
| `auth.py` | `/auth` | Register, login, current user |
| `portal.py` | `/portal` | Everything the website pages do: state, post, book, deliver, invoice, ratings, disputes, KYC, demo reset |
| `shipments.py`, `trucks.py` | `/shipments`, `/trucks` | Plain create/list/get |
| `pools.py` | `/pools` | Preview and create pools, ETA, carbon |
| `tracking.py` | `/tracking` | Tracking events and timeline |
| `recurring.py` | `/recurring` | Repeating shipments and generating their repeats |
| `analytics.py` | `/analytics` | Platform totals for the admin and carbon pages |
| `engine.py` | `/engine` | Every engine algorithm on its own, no database |

See [api-contract.md](api-contract.md) for every endpoint.

### 3.2 Security (`app/api/deps.py`, `app/core/security.py`)

* `POST /auth/login` checks the bcrypt hash and returns a JWT with `sub` (user id) and
  `role`.
* `get_current_user` reads `Authorization: Bearer <token>`, checks it, and loads the user
  (401 otherwise).
* `require_roles(...)` adds a role check (403 otherwise).
* Ownership checks in each endpoint stop users from touching other people's shipments,
  trucks or pools. Admins pass every check.
* `ui_views.py` hides private fields: the delivery OTP only goes to the shipment's owner,
  KYC documents only to admins and the owner.

### 3.3 Logistics engine (`app/services/`)

The engine is plain Python functions and classes. It does not read the database, so the
same code runs behind `/engine` (request data), `/pools` and `/portal` (database rows).

| Service | Feature | How it works |
|---|---|---|
| `route_matching.py` | Route matching | Haversine distance × 1.25 for road km. A shipment matches a truck if its pickup and drop are within a corridor (default 40 km) of the truck's line, in the same direction. Groups open shipments into candidate pools with overlapping delivery windows. OSRM for real road routes when online. |
| `capacity_optimizer.py` | Truck capacity | First-fit decreasing packing by weight, volume and size, skipping incompatible goods. Also spreads shipments over several trucks. |
| `compatibility_rules.py` | Compatibility | Puts each shipment into goods groups (perishable, dry food, medicine, hazardous, construction, fragile, temperature-controlled) and blocks unsafe pairs: perishables, food, medicine or temperature-controlled goods with hazardous goods, and chilled with frozen. Fragile with construction material is a caution, not a block. |
| `cost_splitter.py` | Cost split | Methods `weight`, `volume`, `distance`, `ton_km`, and `space` (the website's "pay for the space you use"). Worked in whole paise so shares add up exactly. |
| `carbon_calculator.py` | Carbon savings | Diesel 0.28 L/km, 2.68 kg CO₂/L. Saving = each shipper's own truck minus one pooled truck. |
| `route_optimizer.py` | Multi-stop route | Best order of pickups and drops (pickup before drop). Exact search up to 6 shipments, heuristic above. |
| `return_trip.py` | Empty return trips | Finds loads along the truck's way home that fit and arrive in time. |
| `dynamic_pricing.py` | Dynamic pricing | Base price × demand × urgency × fill, clamped to 0.85–1.50. |
| `delay_predictor.py` | Delay prediction | ETA from drive time with an IST time-of-day traffic model, 30 min per stop, a 30 min break every 4 h. Flags late / at risk / on time. |
| `recurring.py` | Recurring shipments | Turns a daily or weekly load into one shipment per date. |
| `hub_routing.py` | Hub support | If no direct truck exists, plans two legs through a hub (detour ≤ 30 %, transfer time, handling fee). |
| `ui_views.py` | Website shapes | Turns rows into the shapes the pages use, builds pool codes, corridor names and waypoints, invoice amounts (insurance 0.75 %, GST 12 %). |
| `notifier.py` | Notifications | Saves every alert to the `notifications` table. The hook for a real SMS/WhatsApp/email provider is there but not connected (`delivery_status = LOGGED`). |
| `demo_seed.py` | Demo data | Loads `data/demo_data.json` into an empty database and lets the engine work out the pool numbers. |

### 3.4 Data layer (`app/models/`, `app/db/`)

SQLAlchemy async ORM with one session per request (`get_db`). Tables are created on
startup; there are no migration files. See [database.md](database.md).

---

## 4. Frontend structure

* **Pages** (`src/app/`) are client components. Each protected section has a `layout.tsx`
  that wraps it in `RequireRole`.
* **Store** (`src/lib/store.ts`) is a single object every page uses. It keeps a cache of
  `GET /portal/state`, refreshes it every 8 seconds, and exposes actions (`postShipment`,
  `book`, `deliver`, ...) that call the API and then refresh.
* **Offline store** (`src/lib/offlineStore.ts`) copies the backend's rules (pricing formula,
  OTP check, KYC before booking, one rating per shipment) so the demo still works with no
  backend.
* **i18n** (`src/lib/i18n.ts`, `src/locales/`) translates the UI into Hindi and Kannada.

---

## 5. Key flows

### 5.1 Booking a share of a truck

```
1. Shipper posts a shipment            POST /portal/shipments
      → saved as POSTED, OTP created
      → route_matching checks every active truck → MATCHED if any fit
2. Shipper opens options               GET /portal/shipments/{id}/options
      for each truck on the route:
        corridor check → pool still open? → delivery windows overlap?
        → compatibility_rules.check_pool → capacity_optimizer.optimize_load
        → cost_splitter.space_split → carbon_calculator → dynamic_pricing quote
      → sorted by the shipper's share
3. Shipper books                       POST /portal/shipments/{id}/book
      → KYC verified? → join or start the truck's pool
      → re-plan the whole pool, save every member's new share
      → build waypoints, set e-way bill no., notify everyone
```

### 5.2 Running a trip

```
OPEN/OPTIMIZED ──lock──▶ LOCKED ──start──▶ IN_TRANSIT ──last delivery──▶ COMPLETED
       │                    │
       └──────cancel────────┴──▶ CANCELLED (shipments back to POSTED)
```

* Start: pickups ticked, shipments `IN_TRANSIT`, tracking event added.
* Check-in at a stop: `AT_CHECKPOINT` tracking event, shippers notified.
* Delivery: receiver's 4-digit OTP + signature or photo. The last delivery completes the
  pool.

### 5.3 Pricing ("pay for the space you use")

```
share = trip cost × space used × part of the route travelled

trip cost  = truck route km × truck ₹/km
space used = max(weight / truck max weight, volume / truck max volume)   (≤ 1)
route part = shipment km / truck route km                                (≤ 1)
```

The transporter carries the cost of empty space, so even the first shipper on an empty
truck pays far less than hiring a whole truck. The invoice adds insurance (0.75 % of the
declared value, if chosen) and GST (6 % CGST + 6 % SGST on freight).

---

## 6. Deployment options

| Option | Database | How |
|---|---|---|
| Local demo (Windows) | SQLite file | Two PowerShell windows: `uvicorn` on :8000, `npm run dev` on :3000 |
| Docker Compose | PostgreSQL 16 + PostGIS 3.4 | `docker compose up --build` |

---

## 7. Not built yet (needs paid services)

| Feature | Now | Needed for real use |
|---|---|---|
| SMS / WhatsApp / email | Saved and shown in the app's bell menu | A provider such as Twilio or an SMTP server, wired into `notifier._send_external` |
| Live traffic | Time-of-day traffic model | A paid maps/traffic API |
| E-way bills | Demo 12-digit number | A GST e-way bill portal (GSP) account |
| Payments | Shares are calculated and invoiced, not collected | A payment gateway |
| Migrations | Tables created on startup | Alembic migrations for production |
