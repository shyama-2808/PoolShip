# Software requirements specification

**Project:** PoolShip, a peer-to-peer freight pooling platform
**Version:** 1.0 (matches branch `pool2`)
**Based on:** "PoolShip – Website Feature List" (13 Nov 2026) and the code as built

---

## 1. Introduction

### 1.1 Purpose

This document states what PoolShip must do (functional requirements), how well it must do it
(non-functional requirements), and which requirements the current build meets.

### 1.2 Scope

PoolShip is a website where businesses shipping goods along similar routes share one truck
and split the cost. This cuts freight spend, empty cargo space, fuel use and carbon
emissions. It targets MSMEs in India, where the part-truckload (PTL) gap is estimated at
about ₹1,00,000 crore.

How PoolShip differs from existing players (TrucksUp, Trucknetic, Delhivery, Rivigo, Porter,
BlackBuck, Vahak, LoadShare):

* **Peer-to-peer pooling:** small businesses find each other and split one truck directly,
  instead of going through a large hub network.
* **Transparent cost split and CO₂ savings,** shown to every participant.
* **Niche focus:** MSMEs in one region (the demo uses Bangalore, Chennai, Hosur, Sri City and
  Surat–Mumbai corridors).

### 1.3 Definitions

| Term | Meaning |
|---|---|
| Shipper | A business that sends goods |
| Transporter | A truck owner or driver who carries goods |
| Admin | PoolShip operations staff |
| Pool | One truck trip shared by several shipments |
| Corridor | The band (default 40 km) around a truck's route where pickups and drops can be added |
| PTL | Part-truckload: a load smaller than a full truck |
| KYC / GSTIN | Know-your-customer check / 15-character GST identification number |
| POD | Proof of delivery |
| OTP | One-time password (4 digits) the receiver gives the driver |

### 1.4 References

* [system-architecture.md](system-architecture.md)
* [api-contract.md](api-contract.md)
* [database.md](database.md)
* [backend-setup.md](backend-setup.md), [frontend-setup.md](frontend-setup.md)

---

## 2. Overall description

### 2.1 Users

| User | Goals |
|---|---|
| **Shipper** | Post shipments, join pools, pay only their share, track goods, get invoices |
| **Transporter** | List trucks and routes, fill empty space, run the trip, get paid |
| **Admin** | Verify businesses, monitor pools, resolve disputes, see analytics |

### 2.2 Operating environment

* Backend: Python 3.11+ with FastAPI; SQLite file (demo) or PostgreSQL 16 + PostGIS (Docker).
* Frontend: Node.js 18.17+, Next.js 14, any modern browser (Chrome, Edge, Firefox, Safari),
  desktop or phone.
* Runs fully offline except for maps (OpenStreetMap tiles) and optional OSRM road routing.

### 2.3 Constraints

* No paid services: SMS/WhatsApp/email, live traffic, e-way bills and payments are simulated.
* Units: kg, m³, cm, km, ₹. Times in IST.

### 2.4 Assumptions

* Trucks drive at about 45 km/h average and roads are about 25 % longer than a straight line
  when OSRM is not reachable.
* A medium-duty diesel truck uses 0.28 L/km, and diesel gives 2.68 kg CO₂ per litre.

---

## 3. Functional requirements

Priority: **M** = must (MVP), **S** = should (smart features), **C** = could (extras).
Status: ✅ built, ⚠️ partly built or simulated.

### 3.1 Accounts and access

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-1.1 | Users can sign up as shipper or transporter with email, password (min 6 characters), name, company, phone and GSTIN. | M | ✅ |
| FR-1.2 | Signing up as admin needs a secret admin code. | M | ✅ |
| FR-1.3 | Users log in with email and password and get a token valid for 1 day. | M | ✅ |
| FR-1.4 | Every page and API call checks the user's role; users can only change their own records (admins can change all). | M | ✅ |
| FR-1.5 | Users can edit their profile; changing the GSTIN needs re-verification. | M | ✅ |

### 3.2 Shipment posting (core)

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-2.1 | A shipper enters pickup, drop, goods type, weight, size or volume, and a delivery window. | M | ✅ |
| FR-2.2 | Flags for perishable, hazardous, fragile, and temperature class (ambient, chilled, frozen). | M | ✅ |
| FR-2.3 | Volume is worked out from length × width × height if not given. | M | ✅ |
| FR-2.4 | A delivery window must end after it starts. | M | ✅ |
| FR-2.5 | Each shipment gets a 4-digit delivery OTP, shown only to its shipper. | M | ✅ |

### 3.3 Route matching (core)

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-3.1 | The system finds trucks whose route passes within the corridor of a shipment's pickup and drop, in the same direction. | M | ✅ |
| FR-3.2 | The system groups open shipments with similar routes and overlapping delivery windows into candidate pools. | M | ✅ |
| FR-3.3 | Road distance comes from OSRM when online, with an offline estimate otherwise. | M | ✅ |

### 3.4 Truck capacity optimisation (core)

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-4.1 | The system packs shipments into a truck without going over its weight, volume or box size. | M | ✅ |
| FR-4.2 | Shipments that don't fit are listed with the reason. | M | ✅ |
| FR-4.3 | Shipments can be spread over several trucks with none overloaded. | M | ✅ |

### 3.5 Cost splitting (core)

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-5.1 | Trip cost = truck route km × truck rate per km. | M | ✅ |
| FR-5.2 | Each shipper pays for the space they use: trip cost × max(weight share, volume share) × part of the route travelled. | M | ✅ |
| FR-5.3 | Other split methods are available: weight, volume, distance, ton-km. | M | ✅ |
| FR-5.4 | Shares are exact to the paisa. | M | ✅ |
| FR-5.5 | When someone joins a pool, every member's share is recalculated and members are told if theirs went down. | M | ✅ |
| FR-5.6 | Each option shows the share, the cost of a truck alone, and the saving. | M | ✅ |

### 3.6 Truck listing and booking (core)

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-6.1 | A transporter lists a truck with type, registration, capacity, size, route, departure, rate, driver and return-trip flag. | M | ✅ |
| FR-6.2 | A registration number can't be listed by two transporters or twice on the same route. | M | ✅ |
| FR-6.3 | A shipper sees every truck that can take a shipment, cheapest share first, and books one. | M | ✅ |
| FR-6.4 | Booking is blocked until the shipper's business is KYC-verified. | M | ✅ |
| FR-6.5 | Booking joins the truck's open pool or starts a new one; locked or moving pools take no new bookings. | M | ✅ |

### 3.7 Live tracking (core)

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-7.1 | Pools move OPEN/OPTIMIZED → LOCKED → IN_TRANSIT → COMPLETED, or are cancelled before the trip. | M | ✅ |
| FR-7.2 | The driver checks in at stops; each check-in is a tracking event and alerts shippers. | M | ✅ |
| FR-7.3 | Shippers and transporters see the status, the stops on a map, and a timeline. | M | ✅ |
| FR-7.4 | GPS tracking from the driver's phone. | C | ⚠️ check-ins only |

### 3.8 Smart features

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-8.1 | **Multi-stop route optimisation:** best order of pickups and drops, pickup before drop. | S | ✅ |
| FR-8.2 | **Compatibility rules:** stop unsafe mixes (e.g. food or medicine with hazardous goods, chilled with frozen); warn for fragile with construction goods. | S | ✅ |
| FR-8.3 | **Empty-return-trip matching:** find loads for a truck's trip home; return trucks are flagged. | S | ✅ |
| FR-8.4 | **Carbon savings dashboard:** CO₂ and diesel saved versus separate trucks, per pool and in total. | S | ✅ |
| FR-8.5 | **Dynamic pricing:** price changes with demand, urgency and fill (×0.85 to ×1.50). | S | ✅ shown as a market quote |
| FR-8.6 | **Delay prediction:** ETA with a traffic model, stop times and rest breaks; flag late or at-risk shipments. | S | ⚠️ time-of-day model, not live traffic |

### 3.9 Trust and business features

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-9.1 | **Ratings:** shipper rates transporter after delivery, transporter rates shipper; one per shipment per person; average shown. | S | ✅ |
| FR-9.2 | **KYC/GST verification:** user uploads a GST certificate; admin approves or rejects. | S | ✅ |
| FR-9.3 | **Proof of delivery:** receiver's OTP plus signature or photo; the last delivery completes the pool. | S | ✅ |
| FR-9.4 | **Invoices:** GST invoice (freight, insurance, 6 % CGST + 6 % SGST), save as PDF. | S | ✅ |
| FR-9.5 | **E-way bill:** number on the invoice. | S | ⚠️ demo number |
| FR-9.6 | **Insurance** for high-value goods: 0.75 % of the declared value. | S | ✅ |
| FR-9.7 | **Disputes:** shipper raises a claim with photo; admin sets the outcome. | S | ✅ |
| FR-9.8 | Payment collection. | C | ⚠️ not built |

### 3.10 Extras

| ID | Requirement | Priority | Status |
|---|---|---|---|
| FR-10.1 | **Admin analytics:** top routes, money saved, truck utilisation, pools by status, monthly trend. | C | ✅ |
| FR-10.2 | **Notifications** for every key event, in the app's bell menu, tagged SMS/WhatsApp/email. | C | ⚠️ saved in-app; no real sending |
| FR-10.3 | **Recurring shipments:** daily or weekly loads create shipments automatically and join pools. | C | ✅ (API) |
| FR-10.4 | **Multilingual UI:** English, Hindi, Kannada. | C | ✅ |
| FR-10.5 | **Hub support:** two-leg journeys through a hub when no direct truck exists. | C | ✅ (engine API) |
| FR-10.6 | Admin can reset the demo data. | C | ✅ |

---

## 4. Non-functional requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-1 | Security | Passwords stored only as bcrypt hashes. |
| NFR-2 | Security | Every data-changing call needs a valid JWT and the right role; ownership is checked on the server, not only in the browser. |
| NFR-3 | Privacy | Delivery OTPs are never shown to transporters; KYC documents only to admins and the owner; analytics show totals only. |
| NFR-4 | Correctness | Money is calculated in whole paise, rounding half up, so the same inputs always give the same share. |
| NFR-5 | Availability | If the backend is down, the website still works in offline demo mode with a clear banner. |
| NFR-6 | Performance | Option lists and bookings should return in under 1 second for demo-sized data (tens of trucks and shipments). |
| NFR-7 | Usability | Works on phone and desktop; plain language; three languages. |
| NFR-8 | Portability | Runs on Windows with no Docker and no database server (SQLite), or with Docker and PostgreSQL. |
| NFR-9 | Explainability | Every engine result says why (e.g. why a shipment didn't fit, which factors moved the price, the emission factors used). |
| NFR-10 | Testability | Each engine feature is callable on its own through `/engine`, and covered by pytest (about 160 tests). |
| NFR-11 | Maintainability | One service file per engine feature; typed request and response models. |

---

## 5. External interfaces

| Interface | Use | Notes |
|---|---|---|
| REST API | Website ↔ backend | JSON over HTTP, see [api-contract.md](api-contract.md) |
| OSRM | Road distance and time | Free public server; optional |
| OpenStreetMap | Map tiles and place search | Free; in the browser |
| SMS/WhatsApp/email provider | Notifications | Hook only (`notifier.py`) |
| GST e-way bill portal | E-way bills | Not connected |

---

## 6. Acceptance checks (demo script)

1. Log in as `shipper@peenya.com` / `poolship123`, post a shipment from Bangalore to
   Chennai, and see truck options with a share well below the solo cost.
2. Book the cheapest option; the pool's fill % goes up and other members' shares go down.
3. Log in as `shipper.unverified@delhi.in`; booking is refused until verified. Upload a GST
   certificate, log in as `admin@poolship.in`, approve it, then book.
4. Log in as `driver@nanjundeshwara.in`; lock the pool, start the trip, check in at a stop.
5. Deliver with a wrong OTP (refused), then with the shipper's OTP and a signature (accepted).
6. As the shipper, open the invoice, save it as PDF, rate the transporter, raise a dispute.
7. As admin, resolve the dispute and see the analytics and carbon savings.
8. Switch the language to Hindi and Kannada.
9. Stop the backend and refresh: the site keeps working in offline demo mode.
