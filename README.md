# PoolShip 🚛🌱
> **Peer-to-Peer Freight Pooling Platform for Small Businesses & Transporters**

PoolShip is a digital logistics platform where businesses shipping goods along similar highway corridors share truck capacity and split the cost transparently. It addresses India's **₹1,00,000 crore part-truckload (PTL) gap** for MSMEs, cutting freight spend by 30–50% while reducing empty cargo space, fuel burn, and carbon emissions.

---

## 🏗️ Architecture & Tech Stack

```
PoolShip/
├── backend/                   # Python (FastAPI) Optimization Engine & REST API
│   ├── app/
│   │   ├── api/v1/            # API endpoints (auth, shipments, trucks, pools, tracking, analytics)
│   │   ├── core/              # Config, JWT auth, environment settings
│   │   ├── db/                # PostgreSQL + PostGIS session engine
│   │   ├── models/            # SQLAlchemy ORM models
│   │   ├── schemas/           # Pydantic schemas
│   │   └── services/          # Core Algorithms (Bin-packing, Cost split, CO2, Corridors)
│   ├── tests/                 # Unit tests for capacity and cost-splitting math
│   ├── requirements.txt
│   └── Dockerfile
│
├── frontend/                  # Next.js 15 (TypeScript) + Tailwind CSS
│   ├── src/
│   │   ├── app/               # Next.js App Router (Landing, Shipper, Transporter, Admin, Tracking)
│   │   ├── components/        # UI & Layout components
│   │   ├── lib/               # API clients & utilities
│   │   └── types/             # TypeScript definitions
│   ├── package.json
│   └── Dockerfile
│
├── docker-compose.yml         # Turnkey PostgreSQL/PostGIS, FastAPI & Next.js orchestration
└── README.md
```

### Why this Tech Stack?
* **Python (FastAPI):** Logistics is fundamentally mathematical. Python provides the best ecosystem for operations research:
  * **Bin-packing / Capacity Optimizer:** 3D and 1D Best-Fit-Decreasing load consolidation.
  * **Vehicle Routing & Corridors:** Great-circle cross-track corridor detection and OSRM integration.
  * **Cost-Splitting:** Ton-kilometer ($\text{Ton} \times \text{Km}$) proportional allocation model.
  * **Carbon Savings:** DEFRA/EPA standard diesel truck emission modeling.
* **Next.js 15 (React 19, TypeScript, Tailwind):** Fast, modern, responsive multi-role UI for Shippers, Transporters, and Admins.
* **PostgreSQL + PostGIS:** Industry standard for spatial indexing and highway corridor geometry queries (`ST_DWithin`, `ST_Buffer`).

---

## 🚀 Quickstart

### Option 1: Run with Docker Compose (Recommended)
Make sure Docker is running, then execute:

```bash
docker-compose up --build
```

* **Frontend:** [http://localhost:3000](http://localhost:3000)
* **Backend API Docs (Swagger):** [http://localhost:8000/api/v1/docs](http://localhost:8000/api/v1/docs)
* **PostgreSQL/PostGIS:** `localhost:5432`

---

### Option 2: Run Locally on Windows (no Docker, recommended for the demo)

The backend uses a local SQLite file (`backend/poolship.db`) by default and fills it with the
demo data the first time it starts. No PostgreSQL needed.

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 and log in. **Every demo account's password is `poolship123`**
(the login page also has 1-click demo buttons):

| Account | Role | Shows |
|---|---|---|
| shipper@peenya.com | Shipper (verified) | post shipments, book truck space, invoices, ratings, disputes |
| shipper.unverified@delhi.in | Shipper (not verified) | booking blocked until an admin approves the GST document |
| driver@nanjundeshwara.in | Transporter | own trucks, lock pool, start trip, OTP proof of delivery |
| transporter@gujaratfreight.com | Transporter | Surat → Mumbai pool |
| admin@poolship.in | Admin | KYC approvals, disputes, analytics charts, reset demo data |

Fresh demo data before presenting: Admin page → "Reset demo data", or stop the backend and run
`.venv\Scripts\python scriptseset_demo.py` in `backend`.

If the backend is not running, the website still works in **offline demo mode** (sample data kept in
the browser, amber banner at the top).

**Pricing:** shippers pay for the space they use: trip cost × their share of the truck's capacity
(weight or volume, whichever is bigger) × the part of the route they travel. The transporter carries
the cost of empty space, so the first shipper on an empty truck already pays far less than a truck alone.

**What still needs paid services / API keys (done offline for now):**
* SMS / WhatsApp / email: alerts are saved and shown in the app's bell menu; `backend/app/services/notifier.py`
  has the hook for a provider such as Twilio.
* Live traffic: delays use a time-of-day traffic model; live traffic needs a paid maps API.
* Real e-way bill numbers: needs a GST e-way bill portal (GSP) account; the app shows a demo number.
* Maps: OpenStreetMap tiles (free) need internet; address lookup uses a built-in list of places,
  then OpenStreetMap's free search.

### Option 3: Run Locally (Bare-metal, Linux / macOS)

#### 1. Backend Setup
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

# Run FastAPI dev server
uvicorn app.main:app --reload --port 8000
```

#### 2. Run Algorithmic Tests
```bash
cd backend
pytest tests/
```

#### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Visit [http://localhost:3000](http://localhost:3000).

---

## 🧮 Logistics Engine API & Sample Data

Every engine function can be called directly under `/api/v1/engine` (no database needed). Open Swagger at [http://localhost:8000/api/v1/docs](http://localhost:8000/api/v1/docs), section **Logistics Engine**: each endpoint has a ready-made example built from the sample data.

| Endpoint | What it does |
|---|---|
| `GET /engine/sample-data` | The shared sample data (20 shipments, 5 trucks, 5 users) |
| `POST /engine/compatibility` | Can a shipment share a truck with others (perishable vs hazardous) |
| `POST /engine/optimize-load` | Pack shipments into a truck by weight, volume, size and compatibility |
| `POST /engine/cost-split` | Split a trip's cost (`ton_km`, `weight` or `volume`) |
| `POST /engine/carbon` | CO₂ and diesel saved by pooling |
| `POST /engine/route/distance` | Straight-line and estimated road distance |
| `POST /engine/route/corridor-check` | Is a pickup and drop along a truck's route |
| `POST /engine/route/road-route` | Road distance and time via OSRM (offline estimate if unreachable) |
| `POST /engine/route/match` | Which shipments lie along a truck's route |
| `POST /engine/plan-pool` | Whole pipeline: match, pack, split cost, count CO₂ |
| `GET /engine/demo/{truck_id}` | One-click `plan-pool` for sample truck 1 to 5 |

Sample data lives in `backend/data/sample_data.json` (units: kg, m³, cm, km, ₹). With the backend running:

```bash
cd backend
python scripts/load_sample_data.py   # put the sample users, trucks and shipments in the database (safe to re-run)
python scripts/try_engine.py         # call every engine endpoint and print the results
```

---

## 📋 Build Phases & Roadmap (from Feature Specification)

- [x] **Project Scaffolding & Initial Architecture**
- [ ] **Phase 1: MVP Core**
  - [x] Data models & schemas (Users, Shipments, Trucks, Pools, Tracking)
  - [x] Load consolidation / Bin-packing algorithm (`capacity_optimizer.py`)
  - [x] Fair ton-km cost splitting algorithm (`cost_splitter.py`)
  - [x] Corridor route matching logic (`route_matching.py`)
  - [x] Shipper posting & Transporter listing dashboards
- [ ] **Phase 2: Demo Polish**
  - [x] Interactive simulator on landing page
  - [x] Carbon savings & fuel calculator (`carbon_calculator.py`)
  - [ ] Leaflet / MapLibre interactive route polylines & waypoint visualization
- [ ] **Phase 3: Smart Features**
  - [ ] Multi-stop VRP sequencing with Google OR-Tools / OSRM
  - [x] Hazardous / perishable goods compatibility matrix
  - [x] Empty-return-trip matching indicator
- [ ] **Phase 4: Trust & Business Extras**
  - [x] GSTIN verification queue
  - [x] Digital Proof of Delivery (POD) with OTP release flow
  - [ ] PDF invoice and e-way bill generation

---

## 📄 License
MIT

