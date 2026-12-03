# Database

PoolShip stores its data with **SQLAlchemy 2 (async ORM)**. The same models work on two
databases:

| Where | Database | Connection string (`DATABASE_URL`) |
|---|---|---|
| Local demo (default) | SQLite file `backend/poolship.db` | `sqlite+aiosqlite:///./poolship.db` |
| Docker Compose | PostgreSQL 16 + PostGIS 3.4 | `postgresql+asyncpg://poolship:poolship_secret@db:5432/poolship_db` |

The models live in `backend/app/models/`. The session setup is in `backend/app/db/session.py`
(one async session per request through the `get_db` dependency).

---

## 1. How the schema is created

There are no migration files yet. On every start (`app/main.py`):

1. `Base.metadata.create_all` creates any table that is missing.
2. On PostgreSQL only, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` adds the columns that came
   after the first release (KYC fields, driver fields, insurance, proof of delivery, pool code,
   waypoints, `split_method`, `temperature_class`, `recurring_id`), so an older database
   keeps working.
3. If `SEED_DEMO_DATA=true` and there are no users, the demo data is loaded
   (`services/demo_seed.py`, from `data/demo_data.json`).

To start over: Admin page → **Reset demo data**, or stop the backend and run
`python scripts/reset_demo.py`. Both drop every table and create them again.

---

## 2. Entity relationship diagram

```
                         ┌──────────────────┐
                         │      users       │
                         │ id (PK)          │
                         │ role             │
                         └──┬───┬───┬───┬───┘
        transporter_id      │   │   │   │  user_id
     ┌──────────────────────┘   │   │   └───────────────────────┐
     ▼                          │   │                           ▼
┌──────────┐      shipper_id    │   │ shipper_id        ┌───────────────┐
│  trucks  │   ┌────────────────┘   └──────────┐        │ notifications │
│ id (PK)  │   ▼                               ▼        └───────────────┘
└────┬─────┘ ┌────────────────────┐   ┌─────────────────────┐
     │       │     shipments      │◀──│ recurring_shipments │
     │       │ id (PK)            │   │ id (PK)             │
     │       │ pool_id (FK)       │   └─────────────────────┘
     │       │ recurring_id (FK)  │      recurring_id
     │       └─────────┬──────────┘
     │ truck_id        │ pool_id
     ▼                 ▼
┌───────────────────────────┐        ┌──────────────────┐
│           pools           │◀───────│ tracking_events  │
│ id (PK), truck_id (FK)    │pool_id └──────────────────┘
└───────────────────────────┘
         ▲            ▲
 pool_id │            │ pool_id
┌────────┴──┐    ┌────┴──────┐
│  ratings  │    │ disputes  │   (both also point to shipments and users)
└───────────┘    └───────────┘
```

Relationships in words:

* A **user** is a shipper, transporter or admin.
* A **transporter** owns many **trucks**.
* A **shipper** posts many **shipments**, and may save **recurring shipments** that create
  shipments on each repeat date.
* A **pool** is one trip of one truck. A truck can have many pools over time, but only one
  active pool at a time.
* A **shipment** belongs to at most one pool (`pool_id` is empty until it is booked).
* **Tracking events** are the timeline of a pool.
* **Ratings** and **disputes** are about one shipment in one pool.
* **Notifications** belong to one user.

---

## 3. Tables

Types are the SQLAlchemy types. "PK" = primary key, "FK" = foreign key.

### 3.1 `users`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | Integer | no | auto | PK, indexed |
| email | String | no | | unique, indexed, stored lower-case |
| hashed_password | String | no | | bcrypt hash |
| full_name | String | no | | |
| role | Enum `UserRole` | no | `SHIPPER` | `SHIPPER`, `TRANSPORTER`, `ADMIN` |
| company_name | String | yes | | |
| phone | String | yes | | |
| gst_number | String | yes | | 15-character GSTIN, upper-case |
| is_verified | Boolean | | `false` | true once KYC is approved (admins start true) |
| kyc_document | Text | yes | | uploaded GST certificate as a data URL |
| kyc_document_name | String | yes | | file name |
| kyc_status | String | | `NOT_SUBMITTED` | `NOT_SUBMITTED`, `PENDING`, `APPROVED`, `REJECTED` |
| kyc_note | String | yes | | admin's note on a decision |
| rating | Float | | `5.0` | average of stars received |
| created_at | DateTime (tz) | | now (UTC) | |

### 3.2 `trucks`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | Integer | no | auto | PK |
| transporter_id | Integer | no | | FK → users.id |
| truck_type | String | no | | e.g. "Tata Ace", "32-ft Container" |
| registration_number | String | no | | indexed, not unique (the same truck can be listed again for its return run) |
| max_weight_kg | Float | no | | |
| max_volume_cbm | Float | no | | m³ |
| length_cm / width_cm / height_cm | Float | | 420 / 200 / 200 | cargo box size |
| origin_city | String | no | | |
| origin_lat / origin_lng | Float | no | | |
| destination_city | String | no | | |
| dest_lat / dest_lng | Float | no | | |
| available_date | DateTime (tz) | no | | departure |
| rate_per_km | Float | | 35.0 | ₹ per km |
| driver_name / driver_phone | String | yes | | |
| is_return_trip | Boolean | | `false` | empty run home, cheaper for shippers |
| is_active | Boolean | | `true` | |
| created_at | DateTime (tz) | | now | |

### 3.3 `shipments`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | Integer | no | auto | PK |
| shipper_id | Integer | no | | FK → users.id |
| pool_id | Integer | yes | | FK → pools.id; set when booked |
| recurring_id | Integer | yes | | FK → recurring_shipments.id; set for repeats |
| title | String | no | | |
| goods_type | String | no | | e.g. "textiles", "chemicals"; used by compatibility rules |
| weight_kg | Float | no | | |
| volume_cbm | Float | yes | | worked out from L×W×H if not given |
| length_cm / width_cm / height_cm | Float | | 100 each | |
| is_perishable / is_hazardous / is_fragile | Boolean | | `false` | |
| temperature_class | String | yes | `ambient` | `ambient`, `chilled` (2–8 °C), `frozen` (−18 °C) |
| origin_address, destination_address | String | no | | |
| origin_lat/lng, dest_lat/lng | Float | no | | |
| delivery_window_start / _end | DateTime (tz) | yes | | |
| status | Enum `ShipmentStatus` | no | `POSTED` | see section 4 |
| allocated_cost | Float | yes | | shipper's share in ₹, set by the engine |
| has_insurance | Boolean | | `false` | |
| declared_value | Float | | 0.0 | ₹; premium is 0.75 % of this |
| delivery_otp | String | yes | | 4 digits, shown only to the shipper |
| delivered_at | DateTime (tz) | yes | | |
| proof_signature | Text | yes | | data URL |
| proof_photo | Text | yes | | data URL |
| eway_bill_number | String | yes | | demo 12-digit number |
| created_at | DateTime (tz) | | now | |

### 3.4 `pools`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | Integer | no | auto | PK |
| truck_id | Integer | no | | FK → trucks.id |
| status | Enum `PoolStatus` | no | `OPEN` | see section 4 |
| split_method | String | yes | `ton_km` | `weight`, `volume`, `distance`, `ton_km`, `space` (website pools use `space`) |
| total_distance_km | Float | | 0 | |
| total_cost | Float | | 0 | trip cost in ₹ |
| current_weight_kg / current_volume_cbm | Float | | 0 | what is booked |
| utilization_percentage | Float | | 0 | |
| co2_saved_kg / diesel_saved_litres | Float | | 0 | |
| route_geometry | String | yes | | encoded polyline or GeoJSON (reserved) |
| pool_code | String | yes | | e.g. `POOL-BLR-CHE-01` |
| corridor_name | String | yes | | e.g. "Bangalore → Chennai" |
| waypoints_json | Text | yes | | JSON list `[{name, lat, lng, type: PICKUP/DROP/CHECKPOINT, completed, shipment_id}]` |
| created_at | DateTime (tz) | | now | |

### 3.5 `tracking_events`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | Integer | no | PK |
| pool_id | Integer | no | FK → pools.id |
| status | String | no | `PICKED_UP`, `IN_TRANSIT`, `AT_CHECKPOINT`, `DELIVERED` |
| location_name | String | no | |
| latitude / longitude | Float | no | |
| note | String | yes | |
| proof_photo_url | String | yes | |
| digital_signature | String | yes | |
| delivery_otp | String | yes | stored as `verified`, never the real OTP |
| timestamp | DateTime (tz) | | now |

### 3.6 `recurring_shipments`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | Integer | no | auto | PK |
| shipper_id | Integer | no | | FK → users.id |
| title, goods_type, weight_kg, volume_cbm, sizes, flags, temperature_class | | | | same meaning as in `shipments` |
| origin/destination address, lat, lng | | no | | |
| repeat | String | no | `weekly` | `daily` or `weekly` |
| weekdays | String | yes | | weekly only, e.g. `wed,sat` |
| start_date | Date | no | | |
| end_date | Date | yes | | |
| window_start_time | String | | `09:00` | IST |
| window_end_time | String | | `18:00` | IST |
| window_days | Integer | | 1 | window closes this many days later |
| active | Boolean | no | `true` | false after "stop" |
| created_at | DateTime (tz) | | now | |

### 3.7 `ratings`

| Column | Type | Null | Notes |
|---|---|---|---|
| id | Integer | no | PK |
| pool_id | Integer | no | FK → pools.id |
| shipment_id | Integer | no | FK → shipments.id |
| from_user_id | Integer | no | FK → users.id |
| to_user_id | Integer | no | FK → users.id |
| rating | Integer | no | 1 to 5 |
| comment | String | yes | |
| created_at | DateTime (tz) | | |

Unique constraint `uq_rating_once_per_shipment` on (`shipment_id`, `from_user_id`): one
rating per shipment per person.

### 3.8 `disputes`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | Integer | no | auto | PK |
| pool_id | Integer | yes | | FK → pools.id |
| shipment_id | Integer | no | | FK → shipments.id |
| raised_by_id | Integer | no | | FK → users.id |
| claim_type | String | no | | e.g. Damage, Delay, Missing goods |
| claimed_amount | Float | | 0 | ₹ |
| description | String | no | | |
| photo_url | Text | yes | | evidence as a data URL |
| status | String | | `UNDER_INVESTIGATION` | `OPEN`, `UNDER_INVESTIGATION`, `APPROVED`, `REJECTED` |
| admin_notes | String | yes | | |
| created_at | DateTime (tz) | | now | |

### 3.9 `notifications`

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| id | Integer | no | auto | PK |
| user_id | Integer | no | | FK → users.id, indexed |
| title | String | no | | |
| message | String | no | | |
| type | String | | `INFO` | `INFO`, `SUCCESS`, `WARNING` |
| channel | String | | `WHATSAPP` | `SMS`, `WHATSAPP`, `EMAIL` |
| delivery_status | String | | `LOGGED` | `LOGGED` (no provider set up), `SENT`, `FAILED` |
| created_at | DateTime (tz) | | now | |

---

## 4. Status values

### Shipment status

```
POSTED ──(a truck fits)──▶ MATCHED ──(booked)──▶ POOLED ──(trip starts)──▶ IN_TRANSIT ──(OTP + proof)──▶ DELIVERED
   ▲                                                │
   └──────────────(pool cancelled)──────────────────┘                CANCELLED (reserved)
```

### Pool status

```
OPEN / OPTIMIZED ──lock──▶ LOCKED ──start──▶ IN_TRANSIT ──all delivered──▶ COMPLETED
        │                     │
        └──────cancel─────────┴──▶ CANCELLED
```

Only `OPEN` and `OPTIMIZED` pools accept new bookings. `OPEN`, `OPTIMIZED`, `LOCKED` and
`IN_TRANSIT` count as active.

---

## 5. Demo data

`backend/data/demo_data.json` is loaded into an empty database:

| What | Count | Details |
|---|---|---|
| Users | 6 | 3 shippers (one unverified), 2 transporters, 1 admin; password `poolship123` |
| Trucks | 6 | Bangalore → Chennai (two trucks), Bangalore → Sri City, Surat → Bhiwandi/Mumbai, Peenya → Hosur, Chennai → Bangalore return run |
| Shipments | 20 | |
| Pools | 3 | `POOL-BLR-CHE-01` (locked), `POOL-BLR-SRC-02` (in transit), `POOL-SUR-BHW-03` (optimized) |
| Disputes | 1 | |
| Ratings | 2 | |

Pool numbers (trip cost, shares, fill %, CO₂) are calculated by the engine when the data is
loaded, so they always match what the website would calculate.

A second file, `backend/data/sample_data.json` (25 shipments, 7 trucks, hubs, 4 recurring
shipments), is used by the `/engine` demo endpoints and the tests, not by the website.

---

## 6. Notes and limits

* **Files in the database.** KYC documents, signatures and photos are stored as data URLs
  in text columns. This is simple for a demo; production should keep files in object
  storage and save only a link.
* **No PostGIS queries yet.** Docker uses a PostGIS image, but locations are stored as
  plain latitude/longitude floats and distances are worked out in Python (haversine). This
  keeps SQLite and PostgreSQL behaving the same.
* **No migrations.** Schema changes rely on `create_all` plus `ADD COLUMN IF NOT EXISTS`.
  Use Alembic before production.
* **SQLite locking.** Only one process should write to `poolship.db` at a time, so stop the
  backend before running `reset_demo.py`.
* **Backups.** For the demo, copying `backend/poolship.db` while the backend is stopped is a
  full backup.
