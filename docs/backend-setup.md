# Backend setup guide

The PoolShip backend is a Python **FastAPI** app in the `backend/` folder. It holds the
logistics engine (route matching, truck packing, cost split, CO₂, pricing, ETA and so on)
and the REST API that the website calls.

By default it stores everything in a **local SQLite file** (`backend/poolship.db`), so you do
not need PostgreSQL or Docker to run it.

---

## 1. What you need

| Tool | Version | Check with |
|---|---|---|
| Python | 3.11 or newer (3.12 is what the Dockerfile uses) | `python --version` |
| pip | comes with Python | `python -m pip --version` |
| Git | any recent version | `git --version` |

Internet is optional. Without it, road distances fall back to an offline estimate
(straight line × 1.25) instead of the free OSRM road service.

---

## 2. Run it on Windows (recommended for the demo)

Open **PowerShell window 1** and run:

```powershell
cd C:\path\to\poolship\backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

You only need the first three commands the first time. After that, just:

```powershell
cd C:\path\to\poolship\backend
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

Leave this window open. The frontend runs in a second window (see
[frontend-setup.md](frontend-setup.md)).

### Check it is running

| Open | You should see |
|---|---|
| http://localhost:8000/health | `{"status": "healthy", ...}` |
| http://localhost:8000/api/v1/docs | Swagger page with every endpoint |
| http://localhost:8000/api/v1/redoc | The same API as ReDoc |

---

## 3. Run it on Linux or macOS

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

`--reload` restarts the server when you change a file. Leave it out for a demo.

---

## 4. What happens on first start

When the server starts (`app/main.py`, the `lifespan` function):

1. It creates any missing tables in the database (`Base.metadata.create_all`). There are no
   migration files yet.
2. On PostgreSQL only, it adds columns that were introduced after the first release
   (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`). SQLite gets them from `create_all`
   because the file is created fresh.
3. If `SEED_DEMO_DATA` is true and the database has no users, it loads the demo data from
   `backend/data/demo_data.json` (6 users, 6 trucks, 20 shipments, 3 pools, 1 dispute,
   2 ratings). Pool numbers (trip cost, shares, fill %, CO₂) are worked out by the engine,
   not copied from the file.

### Demo accounts

Every demo account's password is **`poolship123`**.

| Email | Role | Notes |
|---|---|---|
| shipper@peenya.com | Shipper | verified |
| shipper.surat@texfab.in | Shipper | verified |
| shipper.unverified@delhi.in | Shipper | not verified, so booking is blocked until an admin approves the GST document |
| driver@nanjundeshwara.in | Transporter | Bangalore trucks |
| transporter@gujaratfreight.com | Transporter | Surat → Mumbai truck |
| admin@poolship.in | Admin | KYC approvals, disputes, analytics, reset demo |

---

## 5. Settings (`backend/.env`)

Settings live in `app/core/config.py`. Every one has a default, so a `.env` file is
optional. To change one, create `backend/.env` with just the lines you need.

| Setting | Default | What it does |
|---|---|---|
| `DATABASE_URL` | `sqlite+aiosqlite:///./poolship.db` | Which database to use. Use `postgresql+asyncpg://user:pass@host:5432/db` for PostgreSQL. |
| `SEED_DEMO_DATA` | `true` | Load the demo data into an empty database on startup. |
| `DEMO_PASSWORD` | `poolship123` | Password given to every demo account. |
| `SECRET_KEY` | a placeholder | Signs login tokens (JWT). **Change it for anything public.** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `1440` (1 day) | How long a login lasts. |
| `ADMIN_SIGNUP_CODE` | `POOLSHIP-ADMIN` | Code needed to sign up as an admin. Empty blocks admin sign-ups. |
| `CORS_ORIGINS` | `["http://localhost:3000", "http://127.0.0.1:3000"]` | Websites allowed to call the API. |
| `OSRM_BASE_URL` | `https://router.project-osrm.org` | Free road-routing service. |

> **Careful:** `backend/.env.example` points `DATABASE_URL` at PostgreSQL. If you copy it to
> `.env` for the Windows demo, change that line back to
> `DATABASE_URL="sqlite+aiosqlite:///./poolship.db"`, or the backend will look for a
> PostgreSQL server that is not there.

`.env` and `poolship.db` are in `.gitignore`, so they are never committed.

---

## 6. Reset the demo data

Use either of these before a presentation:

* **In the website:** log in as `admin@poolship.in` → Admin page → **Reset demo data**.
* **From the command line:** stop the backend first (SQLite locks the file), then:

  ```powershell
  cd backend
  .venv\Scripts\python scripts\reset_demo.py
  ```

Both drop every table, create them again and reload the demo data.

---

## 7. Helper scripts (`backend/scripts/`)

| Script | What it does |
|---|---|
| `reset_demo.py` | Wipe the database and load the demo data again. |
| `load_sample_data.py` | Load `data/sample_data.json` (5 users, 7 trucks, 25 shipments, 4 recurring shipments) through the API. Safe to re-run. Backend must be running. |
| `try_engine.py` | Call every `/engine` endpoint and print the results. Backend must be running. Use `--api <url>` for another server. |

---

## 8. Run the tests

```powershell
cd backend
.venv\Scripts\python -m pytest tests
```

There are 16 test files (about 160 tests) covering the engine maths (packing, cost split,
carbon, compatibility, route matching, route order, return trips, pricing, ETA, recurring
shipments, hub routing) and the website API with login (`test_portal_and_auth.py`). The
tests use their own in-memory SQLite database, so they never touch `poolship.db`.

---

## 9. Run with Docker (optional)

From the project root:

```bash
docker compose up --build
```

This starts PostgreSQL with PostGIS (`localhost:5432`), the backend (`localhost:8000`) and
the frontend (`localhost:3000`). Docker sets `DATABASE_URL` to the PostgreSQL container.

---

## 10. Folder layout

```
backend/
├── app/
│   ├── main.py            # FastAPI app, CORS, startup (create tables, seed demo data)
│   ├── core/              # config.py (settings), security.py (JWT, bcrypt)
│   ├── db/                # base.py (SQLAlchemy Base), session.py (async engine + get_db)
│   ├── models/            # database tables (see database.md)
│   ├── schemas/           # Pydantic request/response shapes
│   ├── api/
│   │   ├── deps.py        # get_current_user, require_roles
│   │   └── v1/endpoints/  # auth, shipments, trucks, pools, tracking, analytics,
│   │                      # engine, recurring, portal
│   └── services/          # the logistics engine (one file per feature)
├── data/                  # demo_data.json (website demo), sample_data.json (engine samples)
├── scripts/               # reset_demo.py, load_sample_data.py, try_engine.py
├── tests/                 # pytest tests
├── requirements.txt
└── Dockerfile
```

---

## 11. Common problems

| Problem | Fix |
|---|---|
| `python` not found | Install Python from python.org and tick **Add to PATH**, or use `py` instead of `python`. |
| `Activate.ps1 cannot be loaded` | You don't need to activate: call `.venv\Scripts\python` directly, as above. |
| Port 8000 already in use | Close the other backend window, or run on another port (`--port 8001`) and set the frontend's `NEXT_PUBLIC_API_URL` to match. |
| `reset_demo.py` says the database is locked | Stop the backend first, then run it. |
| Website shows the amber **offline demo mode** banner | The backend is not running or not reachable at `NEXT_PUBLIC_API_URL`. Start it and refresh the page. |
| Login works but bookings fail with 403 | The shipper is not verified. Log in as admin and approve their KYC. |
