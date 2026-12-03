# API contract

The PoolShip backend is a REST API built with FastAPI. This document lists every endpoint,
who may call it, what it takes and what it returns.

The live, always-up-to-date version is Swagger at **http://localhost:8000/api/v1/docs**
(OpenAPI JSON at `/api/v1/openapi.json`). Every `/engine` endpoint there has a ready-made
example request.

---

## 1. Conventions

| Item | Value |
|---|---|
| Base URL | `http://localhost:8000/api/v1` |
| Health check | `GET http://localhost:8000/health` (no `/api/v1` prefix) |
| Format | JSON in, JSON out (`Content-Type: application/json`) |
| Auth | `Authorization: Bearer <access_token>` from `POST /auth/login` |
| Token | JWT, HS256, valid for `ACCESS_TOKEN_EXPIRE_MINUTES` (default 1 day). Payload: `sub` = user id, `role`. |
| Units | kg, m³ (`_cbm`), cm, km, ₹ (INR). Times are ISO 8601; delivery windows are read in IST. |
| Files | KYC documents, signatures and photos are sent as **data URLs** (`data:image/png;base64,...`). |

### Roles

| Role | Can |
|---|---|
| `SHIPPER` | post shipments, book truck space, rate, raise disputes |
| `TRANSPORTER` | list trucks, run pools (lock, start, check in, deliver), rate shippers |
| `ADMIN` | everything the others can, plus KYC decisions, dispute decisions, demo reset |

### Errors

Errors use FastAPI's shape:

```json
{ "detail": "Only shippers and admins can do this. You are logged in as a transporter." }
```

Validation errors (422) return `detail` as a list of `{loc, msg, type}`.

| Code | Meaning in PoolShip |
|---|---|
| 400 | Bad input (duplicate email, wrong OTP, bad date range) |
| 401 | Not logged in, or the token is invalid or expired |
| 403 | Logged in, but wrong role, someone else's record, or not KYC-verified |
| 404 | Record not found |
| 409 | Not allowed in the current state (already booked, pool locked, wrong status step) |
| 413 | KYC file too large (over about 2 MB) |
| 422 | Validation failed, or goods that can't share a truck / don't fit |

---

## 2. Authentication (`/auth`)

### `POST /auth/register` — public

Create an account. Returns **201** with the user.

```json
{
  "email": "owner@mybusiness.in",
  "password": "at-least-6-chars",
  "full_name": "Asha Rao",
  "role": "SHIPPER",
  "company_name": "Rao Textiles",
  "phone": "+91 98450 00000",
  "gst_number": "29ABCDE1234F1Z5",
  "admin_code": null
}
```

* `role`: `SHIPPER` (default), `TRANSPORTER` or `ADMIN`. `ADMIN` needs `admin_code` equal to
  the server's `ADMIN_SIGNUP_CODE`, otherwise **403**.
* Duplicate email → **400**.
* Shippers and transporters start unverified (`kyc_status: NOT_SUBMITTED`).

### `POST /auth/login` — public

```json
{ "email": "shipper@peenya.com", "password": "poolship123" }
```

Response:

```json
{
  "access_token": "eyJhbGciOi...",
  "token_type": "bearer",
  "role": "SHIPPER",
  "user_id": 1,
  "full_name": "...",
  "expires_in_minutes": 1440
}
```

Wrong email or password → **401** `Incorrect email or password`.

### `POST /auth/token` — public

Same as login but takes a form (`username` = email, `password`). Used by Swagger's
**Authorize** button.

### `GET /auth/me` — logged in

Returns the current user (`UserResponse`):

```json
{
  "id": 1, "email": "...", "full_name": "...", "role": "SHIPPER",
  "company_name": "...", "phone": "...", "gst_number": "...",
  "is_verified": true, "rating": 4.5,
  "kyc_status": "APPROVED", "kyc_document_name": "gst.pdf", "kyc_note": null,
  "created_at": "2026-11-28T10:00:00Z"
}
```

### `PATCH /auth/me` — logged in

Change any of `full_name`, `company_name`, `phone`, `gst_number`. A new GST number makes a
shipper or transporter unverified again until an admin re-approves it.

---

## 3. Website API (`/portal`)

These are the endpoints the website pages use. All need a login token.

### `GET /portal/state` — logged in

Everything the user may see, in the shapes the pages use (see `frontend/src/lib/types.ts`):

```json
{
  "user": {User},
  "users": [User],
  "trucks": [Truck],
  "shipments": [Shipment],
  "pools": [Pool],
  "disputes": [Dispute],
  "ratings": [Rating],
  "notifications": [Notification]
}
```

What each role gets:

| Role | Trucks | Shipments | Pools |
|---|---|---|---|
| Shipper | active trucks, plus trucks of their pools | their own | active pools, plus pools their shipments are in |
| Transporter | their own | shipments on their trucks | pools on their trucks |
| Admin | all | all | all |

Privacy rules: the delivery OTP is only sent to the shipper who owns the shipment (and
admins), never to the transporter. KYC documents are only sent to admins and the owner.
`users` only holds the caller and the people on the other side of their trips (admins see
everyone). Notifications are the caller's latest 25.

### `POST /portal/shipments` — shipper or admin

Post a shipment. It is matched against the listed trucks straight away.

```json
{
  "title": "CNC spare parts",
  "goods_type": "machinery",
  "weight_kg": 450,
  "volume_cbm": 1.2,
  "length_cm": 120, "width_cm": 100, "height_cm": 100,
  "is_perishable": false, "is_hazardous": false, "is_fragile": true,
  "temperature_class": "ambient",
  "origin_address": "Peenya, Bangalore", "origin_lat": 13.03, "origin_lng": 77.52,
  "destination_address": "Guindy, Chennai", "dest_lat": 13.01, "dest_lng": 80.21,
  "delivery_window_start": "2026-12-05T09:00:00+05:30",
  "delivery_window_end": "2026-12-06T18:00:00+05:30",
  "has_insurance": true,
  "declared_value": 200000
}
```

* `volume_cbm` may be left out; it is then length × width × height.
* `temperature_class`: `ambient`, `chilled` or `frozen`.
* Window end before start → **422**.

Response: `{"shipment_id": 21, "status": "MATCHED", "options": 2}`. Status is `MATCHED` if
at least one truck can take it, otherwise `POSTED`. A 4-digit delivery OTP is created.

### `GET /portal/shipments/{id}/options` — owner shipper or admin

Trucks this shipment can go on now, cheapest share first. Nothing is saved. Returns `[]`
once the shipment is booked. A truck is listed only if its route passes the pickup and
drop, its pool is still `OPEN` or `OPTIMIZED`, delivery windows overlap, the goods are
compatible, and everything still fits.

```json
[{
  "truck_id": 1, "pool_id": 1, "pool_code": "POOL-BLR-CHE-01",
  "corridor_name": "Bangalore → Chennai",
  "truck_type": "32-ft Container", "registration_number": "KA-01-MJ-4491",
  "driver_name": "...", "is_return_trip": false, "departure": "2026-12-05T06:00:00+05:30",
  "your_share": 2140.5, "solo_cost": 12250.0, "saving": 10109.5,
  "trip_cost": 12250.0, "trip_km": 350.0, "shippers_after": 3,
  "fill_now_pct": 42.0, "fill_after_pct": 60.0, "co2_saved_kg": 210.1,
  "market_price": 2354.6, "market_multiplier": 1.1,
  "market_factors": {"demand": "...", "urgency": "...", "fill": "..."}
}]
```

`your_share` is the price charged (pay for the space you use). `market_price` is the
dynamic-pricing quote, shown for comparison.

### `POST /portal/shipments/{id}/book` — owner shipper or admin

```json
{ "truck_id": 1 }
```

Joins the truck's open pool, or starts a new one. Every member's share is worked out again,
and shippers whose share went down get a notification. An e-way bill number (demo format) is
set.

Response: `{"pool_id": 1, "allocated_cost": 2140.5}`

| Error | When |
|---|---|
| 403 | The shipper is not KYC-verified |
| 409 | Already booked, or the truck can no longer take it (full, locked, wrong route, incompatible goods) |

### `POST /portal/shipments/{id}/deliver` — the pool's transporter or admin

Proof of delivery at the drop.

```json
{ "otp": "4821", "signature": "data:image/png;base64,...", "photo": null }
```

* The pool must be `IN_TRANSIT` (else **409**).
* OTP must match the shipment's OTP (else **400**).
* At least one of `signature` or `photo` is required (else **422**).

Response: `{"delivered": true, "pool_completed": false}`. When the last shipment of the
pool is delivered, the pool becomes `COMPLETED`.

### `GET /portal/shipments/{id}/invoice` — owner shipper, the pool's transporter, or admin

```json
{
  "invoice_number": "PS-INV-00021",
  "eway_bill_number": "28xxxxxxxxxx",
  "date": "...",
  "shipment": {Shipment}, "shipper": {User}, "transporter": {User}, "truck": {Truck},
  "pool": {"pool_code": "...", "corridor_name": "...", "split_method": "space",
           "trip_cost": 12250.0, "shippers": 3},
  "amounts": {"freight": 2140.5, "insurance": 1500.0, "cgst": 128.43,
              "sgst": 128.43, "total": 3897.36}
}
```

Insurance = 0.75 % of the declared value (only if `has_insurance`). GST = 12 % of freight
(6 % CGST + 6 % SGST).

### `POST /portal/trucks` — transporter or admin

```json
{
  "truck_type": "32-ft Container", "registration_number": "KA-01-MJ-4491",
  "max_weight_kg": 7000, "max_volume_cbm": 60,
  "length_cm": 975, "width_cm": 240, "height_cm": 240,
  "origin_city": "Bangalore", "origin_lat": 12.97, "origin_lng": 77.59,
  "destination_city": "Chennai", "dest_lat": 13.08, "dest_lng": 80.27,
  "available_date": "2026-12-05T06:00:00+05:30",
  "rate_per_km": 35,
  "driver_name": "Ravi", "driver_phone": "+91 90000 00000",
  "is_return_trip": false
}
```

Response: `{"truck_id": 7}`. **400** if the registration number belongs to another
transporter, or is already listed on the same route.

### `POST /portal/pools/{id}/status` — the pool's transporter or admin

```json
{ "status": "LOCKED" }
```

Allowed steps:

| To | From |
|---|---|
| `LOCKED` | `OPEN`, `OPTIMIZED` (needs at least one shipment) |
| `IN_TRANSIT` | `LOCKED` (marks pickups done, shipments become `IN_TRANSIT`) |
| `COMPLETED` | `IN_TRANSIT` (only when every shipment has proof of delivery) |
| `CANCELLED` | `OPEN`, `OPTIMIZED`, `LOCKED` (shipments go back to `POSTED`) |

Any other step → **409**. Response: `{"pool_id": 1, "status": "LOCKED"}`.

### `POST /portal/pools/{id}/waypoints/{index}` — the pool's transporter or admin

```json
{ "completed": true }
```

Driver checks in at a stop. Adds an `AT_CHECKPOINT` tracking event and notifies the
shippers. Drops can't be ticked here (they are ticked by proof of delivery) → **409**.
Response: `{"waypoints": [Waypoint]}`.

### `POST /portal/ratings` — the shipment's shipper or the pool's transporter

```json
{ "shipment_id": 21, "rating": 5, "comment": "On time" }
```

* Shipper rates the transporter (only after delivery). Transporter rates the shipper.
* One rating per shipment per person (else **409**).
* The rated user's average `rating` is updated.

### `POST /portal/disputes` — owner shipper or admin

```json
{
  "shipment_id": 21,
  "claim_type": "Damage",
  "claimed_amount": 5000,
  "description": "Two cartons crushed",
  "photo_url": "data:image/jpeg;base64,..."
}
```

Response: `{"dispute_id": 3}`. Status starts at `UNDER_INVESTIGATION`. Admins are notified.

### `PATCH /portal/disputes/{id}` — admin

```json
{ "status": "APPROVED", "admin_notes": "Refund approved" }
```

`status` is one of `OPEN`, `UNDER_INVESTIGATION`, `APPROVED`, `REJECTED`.

### `POST /portal/kyc` — logged in

```json
{ "document_name": "gst.pdf", "document": "data:application/pdf;base64,...", "gst_number": "29ABCDE1234F1Z5" }
```

* `document` must be a data URL, at most about 2 MB (**413** above that).
* GSTIN must be 15 letters and digits (**422** otherwise).
* Sets `kyc_status` to `PENDING` and notifies admins.

### `POST /portal/users/{id}/kyc` — admin

```json
{ "approve": true, "note": null }
```

Sets `is_verified` and `kyc_status` (`APPROVED` or `REJECTED`) and notifies the user.

### `POST /portal/admin/reset-demo` — admin

Drops every table, creates them again and reloads the demo data. Response: `{"reset": true}`.

---

## 4. Record endpoints

Simpler CRUD-style endpoints. The website uses `/portal` instead, but these are handy for
Postman and scripts.

### Shipments (`/shipments`)

| Method and path | Who | Notes |
|---|---|---|
| `POST /shipments/` | shipper, admin | Body `ShipmentCreate` (same fields as the portal body). Admins may pass `?shipper_id=`. |
| `GET /shipments/` | logged in | Shippers see their own, transporters those on their trucks, admins all. Filters `?status=` and `?shipper_id=`. |
| `GET /shipments/{id}` | logged in | **403** if a shipper asks for someone else's. |

### Trucks (`/trucks`)

| Method and path | Who | Notes |
|---|---|---|
| `POST /trucks/` | transporter, admin | Body `TruckCreate`. Admins may pass `?transporter_id=`. |
| `GET /trucks/` | public | Active trucks. Filters `?origin=` and `?destination=` (partial city name). |
| `GET /trucks/{id}` | public | One truck. |

### Pools (`/pools`)

| Method and path | Who | Notes |
|---|---|---|
| `POST /pools/optimize` | public | Preview: body `{"truck_id", "shipment_ids", "split_method"}`. Returns what fits, utilisation, trip cost, each share, CO₂. Saves nothing. |
| `POST /pools/` | transporter, admin | Create a pool from that body. Refuses missing shipments (404), already pooled (409), incompatible goods or goods that don't fit (422). |
| `GET /pools/active/eta` | public | ETA and late flags for every active pool. |
| `GET /pools/{id}` | public | Pool with its shipments and truck. |
| `GET /pools/{id}/eta` | public | ETA and per-shipment delay flags. |
| `GET /pools/{id}/carbon` | public | Fuel and CO₂, separate trucks versus this pool. |

`split_method` is one of `weight`, `volume`, `distance`, `ton_km` (default) or `space`.

### Tracking (`/tracking`)

| Method and path | Who | Notes |
|---|---|---|
| `POST /tracking/` | the pool's transporter, admin | Body `{"pool_id", "status", "location_name", "latitude", "longitude", "note"?, ...}`. Status `IN_TRANSIT` moves the pool and its shipments to in transit. `DELIVERED` completes the pool only if every shipment already has proof of delivery (else 409). |
| `GET /tracking/pool/{pool_id}` | logged in | Timeline, newest first. |

### Recurring shipments (`/recurring`)

| Method and path | Who | Notes |
|---|---|---|
| `POST /recurring/` | shipper, admin | Save a repeating load (`repeat`: `daily` or `weekly`, `weekdays`: `"wed,sat"`, `start_date`, `end_date`, `window_start_time`, `window_end_time`, `window_days`, plus the shipment fields). |
| `GET /recurring/` | public | All recurring shipments. |
| `GET /recurring/{id}` | public | One. |
| `POST /recurring/{id}/stop` | owner shipper, admin | Stop it repeating. |
| `POST /recurring/generate` | admin | `?from_date=&to_date=&auto_join=true`. Posts one shipment per repeat date that doesn't have one yet (safe to re-run), and with `auto_join` puts each into a matching open pool with room. Range at most 92 days. |

### Analytics (`/analytics`)

`GET /analytics/summary` — public. Totals only, no personal data:

```json
{
  "platform_metrics": {
    "total_pools": 3, "total_shipments_pooled": 9, "active_trucks": 6,
    "average_truck_utilization_pct": 61.2, "shippers": 3, "transporters": 2,
    "pools_by_status": {"LOCKED": 1, "IN_TRANSIT": 1, "OPTIMIZED": 1},
    "freight_booked_inr": 18000.0, "money_saved_inr": 52000.0
  },
  "top_routes": [{"route": "Bangalore → Chennai", "shipments": 4, "pools": 1, "co2_saved_kg": 300.0}],
  "monthly": [{"month": "2026-11", "co2_saved_kg": 600.0, "money_saved_inr": 52000.0, "pools": 3}],
  "environmental_impact": {
    "total_co2_saved_kg": 600.0, "total_diesel_saved_litres": 224.0,
    "equivalent_trees_planted": 27.6, "emission_factors": {...}
  }
}
```

(Numbers above are examples, not real output.)

---

## 5. Logistics engine (`/engine`)

The engine endpoints are **public and save nothing**. They work only on the data in the
request, or on the built-in sample data (`backend/data/sample_data.json`) for the `demo`
endpoints. They exist so each algorithm can be tested on its own in Swagger or Postman.

| Method and path | What it does | Main request fields |
|---|---|---|
| `GET /engine/sample-data` | The sample data (25 shipments, 7 trucks, hubs, recurring shipments) | – |
| `POST /engine/compatibility` | Can a candidate shipment share a truck with others? | `existing_items`, `candidate` |
| `POST /engine/compatibility/pool` | Check a whole pool's goods | `shipments` |
| `GET /engine/compatibility/rules` | Rule table: which goods can't share a truck | – |
| `POST /engine/optimize-load` | Pack shipments into one truck (weight, volume, size, compatibility) | `truck`, `shipments` |
| `POST /engine/assign-trucks` | Spread shipments over several trucks, none overloaded | `trucks`, `shipments` |
| `POST /engine/cost-split` | Split the trip cost between shippers | `shipments`, `split_method`, and `total_trip_cost` or `trip_distance_km` + `rate_per_km` |
| `POST /engine/carbon` | CO₂ and diesel saved by pooling | `pooled_route_distance_km`, `num_participants`, `detour_km` |
| `POST /engine/carbon/compare` | Each shipper's own truck versus one pooled truck | `separate_trip_km`, `pooled_truck_km` |
| `POST /engine/route/distance` | Straight-line and estimated road distance | `origin`, `destination` |
| `POST /engine/route/corridor-check` | Are a pickup and drop along a truck's route? | `pickup`, `drop`, `truck_start`, `truck_end`, `corridor_tolerance_km` |
| `POST /engine/route/road-route` | Road km and time through stops (OSRM, offline fallback) | `stops`, `use_osrm` |
| `POST /engine/route/optimize-stops` | Best pickup/drop order (pickup before drop) | `shipments`, `start`, `end`, `use_osrm` |
| `GET /engine/demo-stops/{truck_id}` | Demo of the above for a sample truck | `?use_osrm=` |
| `POST /engine/return-trip` | Loads for a truck's empty trip home | `truck`, `shipments`, `corridor_tolerance_km`, `unloading_hours` |
| `GET /engine/demo-return/{truck_id}` | Demo of the above | – |
| `POST /engine/price` | Dynamic price from demand, urgency and fill | `shipment`, `truck`, `truck_fill_pct`, `urgency`, ... |
| `GET /engine/demo-price/{shipment_id}` | Same shipment priced in different situations | `?truck_id=` |
| `POST /engine/eta` | ETA and which shipments may be late | `truck`, `shipments`, `departure_time`, `traffic_multiplier` |
| `GET /engine/demo-eta` | ETA for every sample truck's pool | `?delay_hours=` |
| `POST /engine/route/match` | Which shipments are along a truck's route | `truck`, `shipments`, `corridor_tolerance_km` |
| `POST /engine/route/pools` | Group open shipments into candidate pools | `shipments`, `corridor_tolerance_km` |
| `GET /engine/demo-pools` | Demo of the above for the sample shipments | – |
| `POST /engine/plan-pool` | Whole pipeline: match, pack, split cost, count CO₂ | `truck`, `shipments`, `corridor_tolerance_km`, `split_method` |
| `GET /engine/demo/{truck_id}` | `plan-pool` for a sample truck | – |
| `POST /engine/recurring/expand` | One shipment per repeat date | recurring shipments + date range |
| `POST /engine/recurring/pools` | Repeats join pools with the one-off shipments | recurring + one-off shipments |
| `GET /engine/demo-recurring` | Demo for a week | `?from_date=2026-12-01&to_date=2026-12-07` |
| `GET /engine/hubs` | Sample hubs where goods can change trucks | – |
| `POST /engine/hub-route` | Two-leg journey through a hub when no direct truck exists | `shipment`, `trucks`, `hubs`, `max_detour_pct` |
| `GET /engine/demo-hub/{shipment_id}` | Demo (try shipment 20) | – |

Full request and response models are in `backend/app/schemas/engine.py` and in Swagger.

---

## 6. Typical flow

```
Shipper                          Backend                               Transporter
  │ POST /auth/login ───────────▶ token                                   │
  │ POST /portal/shipments ─────▶ shipment POSTED/MATCHED, OTP made       │
  │ GET  /portal/shipments/21/options ─▶ trucks + shares                  │
  │ POST /portal/shipments/21/book ────▶ joins pool, shares re-split ───▶ notification
  │                                     ◀── POST /portal/pools/1/status LOCKED
  │                                     ◀── POST /portal/pools/1/status IN_TRANSIT
  │ notification ◀────────────────────  ◀── POST /portal/pools/1/waypoints/2
  │ (gives OTP to receiver)             ◀── POST /portal/shipments/21/deliver (OTP + signature)
  │ GET /portal/shipments/21/invoice                                       │
  │ POST /portal/ratings ──────────────▶                                   │
```
