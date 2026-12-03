# Frontend setup guide

The PoolShip website is a **Next.js 14** app (React 18, TypeScript, Tailwind CSS) in the
`frontend/` folder. It talks to the FastAPI backend over REST. If the backend is not
running, it still works in **offline demo mode** on sample data kept in the browser.

---

## 1. What you need

| Tool | Version | Check with |
|---|---|---|
| Node.js | 18.17 or newer (the Dockerfile uses Node 22) | `node --version` |
| npm | comes with Node | `npm --version` |

---

## 2. Run it on Windows

Start the backend first in PowerShell window 1 (see [backend-setup.md](backend-setup.md)).
Then open **PowerShell window 2**:

```powershell
cd C:\path\to\poolship\frontend
npm install
npm run dev
```

`npm install` is only needed the first time, or after `package.json` changes.

Open **http://localhost:3000** and log in. The login page has one-click buttons for the
demo accounts. Every demo password is **`poolship123`**.

On Linux or macOS the commands are the same.

---

## 3. Scripts (`package.json`)

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000 with hot reload. |
| `npm run build` | Production build (also type-checks the code). |
| `npm run start` | Serve the production build (run `npm run build` first). |
| `npm run lint` | Next.js lint. |

---

## 4. Settings

There is one setting. Put it in `frontend/.env.local` if you need to change it:

```
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
```

That is also the default when the variable is not set (`src/lib/api.ts`). Change it only
if the backend runs on another host or port. Restart `npm run dev` after changing it.

---

## 5. Live mode and offline mode

`src/lib/store.ts` decides which mode to use when the page loads:

1. It calls `GET /health` on the backend (2.5 second timeout).
2. **Live mode** (backend answered): login sends email and password to
   `POST /auth/login`, the token is kept in `localStorage` (`poolship_token`) and sent as
   `Authorization: Bearer <token>`. All data comes from `GET /portal/state`, and every
   action is a backend call. The store refreshes every 8 seconds, so a shipper window and a
   transporter window stay in sync.
3. **Offline mode** (no answer): `src/lib/offlineStore.ts` runs the same rules on
   `src/data/sample_data.json` stored in this browser's `localStorage`. An amber banner
   says so. Nothing is shared between browsers in this mode.

Pages never call the API directly. They read from the store with `useStore()` and call its
actions, which return `{ ok, message }`.

---

## 6. Pages

| URL | Who can open it | What it shows |
|---|---|---|
| `/` | everyone | Landing page with the pooling animation and savings simulator |
| `/login` | everyone | Log in, sign up, one-click demo accounts |
| `/shipper` | shippers | Post shipments, see truck options and your share, book, rate, raise disputes |
| `/transporter` | transporters | List trucks, see pools, lock pool, start trip, check in at stops, OTP proof of delivery |
| `/tracking` and `/tracking/[id]` | shippers, transporters | Live status, map of stops, timeline, proof of delivery |
| `/invoice/[id]` | shippers, transporters | GST invoice and consignment note, "Save as PDF" through the browser's print dialog |
| `/profile` | all logged-in users | Profile, GST number, KYC document upload |
| `/admin` | admins | KYC approvals, disputes, analytics charts, reset demo data |
| `/carbon-savings` | everyone | CO₂ and diesel saved, from `/analytics/summary` |
| `/engine` | everyone | Logistics engine showcase: calls the `/engine/demo-*` endpoints |

Role checks are done by `src/components/auth/RequireRole.tsx` in each section's
`layout.tsx`. Admins can open every page. The backend checks the same rules on every call,
so the frontend check is only for a friendly screen.

---

## 7. Languages

The navbar has a language picker for **English, Hindi and Kannada**. The choice is saved
in `localStorage` (`poolship_language`).

* `src/locales/translations.ts`: fixed labels by key.
* `src/locales/phrases.ts`: the English sentence is the key, with the Hindi and Kannada
  versions next to it. Text missing from the list stays in English.
* `src/lib/i18n.ts`: `useTx()` returns `tx(text, vars)` for the chosen language.

To translate new text, wrap it in `tx("...")` and add a row to `phrases.ts`.

---

## 8. Maps

`src/components/map/RouteMap.tsx` draws the truck's stops and route with **Leaflet** and
free **OpenStreetMap** tiles. No API key is needed. Without internet the stops and line
still draw on a blank map. Place search uses a built-in list of places first
(`src/lib/geo.ts`), then OpenStreetMap's free search.

---

## 9. Folder layout

```
frontend/
├── src/
│   ├── app/                 # Next.js App Router pages (see the table above)
│   ├── components/
│   │   ├── auth/            # RequireRole
│   │   ├── home/            # PoolingStory (landing animation)
│   │   ├── layout/          # Navbar, Footer, PageGuide
│   │   └── map/             # RouteMap (Leaflet)
│   ├── data/                # sample_data.json for offline mode
│   ├── lib/
│   │   ├── api.ts           # fetchApi + engineApi (base URL, error messages)
│   │   ├── store.ts         # live store (backend) + mode switch
│   │   ├── offlineStore.ts  # offline store (browser only)
│   │   ├── types.ts         # shared TypeScript types
│   │   ├── useStore.ts      # React hook that re-renders on store changes
│   │   ├── i18n.ts          # translation hook
│   │   ├── geo.ts           # place list and lookup
│   │   └── utils.ts
│   └── locales/             # translations.ts, phrases.ts
├── package.json
├── tailwind.config.ts
├── tsconfig.json            # "@/..." means "src/..."
└── Dockerfile
```

---

## 10. Common problems

| Problem | Fix |
|---|---|
| Amber "offline demo mode" banner | The backend is not running at `NEXT_PUBLIC_API_URL`. Start it, then refresh. |
| `npm` not found | Install Node.js LTS from nodejs.org and open a new PowerShell window. |
| Port 3000 in use | Next.js offers the next free port (3001). If you use it, add `http://localhost:3001` to the backend's `CORS_ORIGINS`. |
| Calls fail with a CORS error | The website's address is not in the backend's `CORS_ORIGINS`. |
| Map is grey | No internet for the OpenStreetMap tiles. The stops still show. |
| Old data after a reset | Log out and in again, or refresh the page. |
