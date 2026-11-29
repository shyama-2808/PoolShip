/**
 * OFFLINE fallback, used only when the backend can't be reached (see store.ts).
 *
 * Works on the sample data saved in this browser (localStorage) and follows the same rules
 * as the backend: password login, OTP + signature/photo for delivery (no master OTP),
 * OTP hidden from transporters, pay-for-the-space-you-use pricing (same formula as the engine), one rating
 * per shipment, KYC approval before booking. Nothing here is shared with other browsers.
 */
import sampleData from "@/data/sample_data.json";
import type {
  User, Truck, Shipment, Pool, Dispute, Rating, NotificationItem, BookingOption, Invoice, Analytics, Result, Waypoint,
} from "./types";

const K = {
  USERS: "poolship_off_users",
  PASSWORDS: "poolship_off_passwords",
  TRUCKS: "poolship_off_trucks",
  SHIPMENTS: "poolship_off_shipments",
  POOLS: "poolship_off_pools",
  DISPUTES: "poolship_off_disputes",
  RATINGS: "poolship_off_ratings",
  CURRENT: "poolship_off_current_user",
  NOTES: "poolship_off_notifications",
};
export const DEMO_PASSWORD = "poolship123";
const ROAD_FACTOR = 1.25;
const INSURANCE_RATE = 0.0075;
const GST_RATE = 0.12;
const CORRIDOR_KM = 40;

// ------------------------------------------------------------ maths shared with the engine

function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371, toRad = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(toRad(lat2 - lat1) / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lng2 - lng1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
const roadKm = (a: number, b: number, c: number, d: number) => haversine(a, b, c, d) * ROAD_FACTOR;
const shipmentKm = (s: Shipment) => roadKm(s.origin_lat, s.origin_lng, s.dest_lat, s.dest_lng);
const truckKm = (t: Truck) => roadKm(t.origin_lat, t.origin_lng, t.dest_lat, t.dest_lng);
const round2 = (x: number) => Math.round(x * 100) / 100;

/** Distance (km) of a point from the truck's straight path, and how far along it lies. */
function offRoute(t: Truck, lat: number, lng: number) {
  const ky = 111.32, kx = 111.32 * Math.cos((t.origin_lat * Math.PI) / 180);
  const ax = 0, ay = 0, bx = (t.dest_lng - t.origin_lng) * kx, by = (t.dest_lat - t.origin_lat) * ky;
  const px = (lng - t.origin_lng) * kx, py = (lat - t.origin_lat) * ky;
  const len2 = bx * bx + by * by || 1;
  const u = ((px - ax) * bx + (py - ay) * by) / len2;
  const cx = u * bx, cy = u * by;
  return { off: Math.hypot(px - cx, py - cy), along: u };
}

function onCorridor(t: Truck, s: Shipment): boolean {
  const p = offRoute(t, s.origin_lat, s.origin_lng), d = offRoute(t, s.dest_lat, s.dest_lng);
  const slack = CORRIDOR_KM / Math.max(1, haversine(t.origin_lat, t.origin_lng, t.dest_lat, t.dest_lng));
  return p.off <= CORRIDOR_KM && d.off <= CORRIDOR_KM && p.along >= -slack && d.along <= 1 + slack && p.along <= d.along;
}

/** Ton-km split in whole paise, largest remainder (same as CostSplitter.calculate_split). */
function tonKmSplit(total: number, members: Shipment[]): Record<number, number> {
  const paise = Math.round(total * 100);
  let w = members.map((s) => (s.weight_kg / 1000) * shipmentKm(s));
  let sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) { w = members.map(() => 1); sum = members.length; }
  const exact = w.map((x) => (paise * x) / sum);
  const floor = exact.map(Math.floor);
  let left = paise - floor.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => [e - floor[i], i] as [number, number]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) { if (left-- <= 0) break; floor[i] += 1; }
  const out: Record<number, number> = {};
  members.forEach((s, i) => { out[s.id] = floor[i] / 100; });
  return out;
}

/** Pay for the space you use (same as CostSplitter.space_split): cost x space used x part of the route. */
function spaceSplit(total: number, tripKm: number, t: Truck, members: Shipment[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const s of members) {
    const space = Math.min(1, Math.max(s.weight_kg / t.max_weight_kg, (s.volume_cbm || 0) / t.max_volume_cbm));
    const route = tripKm > 0 ? Math.min(1, shipmentKm(s) / tripKm) : 1;
    out[s.id] = Math.round(total * 100 * space * route) / 100;
  }
  return out;
}

function planPool(t: Truck, members: Shipment[]) {
  const kg = members.reduce((a, s) => a + s.weight_kg, 0);
  const cbm = members.reduce((a, s) => a + (s.volume_cbm || 0), 0);
  const km = truckKm(t);
  const cost = round2(km * t.rate_per_km);
  const separate = members.reduce((a, s) => a + shipmentKm(s), 0);
  const litres = Math.max(0, separate - (members.length ? km : 0)) * 0.28;
  const wPct = round2((100 * kg) / t.max_weight_kg), vPct = round2((100 * cbm) / t.max_volume_cbm);
  return {
    fits: kg <= t.max_weight_kg && cbm <= t.max_volume_cbm, kg, cbm, km, cost,
    shares: spaceSplit(cost, km, t, members), wPct, vPct, overall: Math.max(wPct, vPct),
    co2: round2(litres * 2.68), diesel: round2(litres),
  };
}

const CLASH: [RegExp, RegExp][] = [[/perish|food|agri|cold/i, /chem|hazard/i]];
function compatible(members: Shipment[]): boolean {
  const food = members.some((s) => s.is_perishable || CLASH[0][0].test(s.goods_type));
  const haz = members.some((s) => s.is_hazardous || CLASH[0][1].test(s.goods_type));
  return !(food && haz);
}

function pwHash(email: string, pw: string): string {
  // Offline demo only (the real backend uses bcrypt). Simple FNV-1a hash of email+password.
  let h = 2166136261;
  for (const c of `${email.toLowerCase()}::${pw}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}

// ------------------------------------------------------------ the store

type Listener = () => void;

class OfflineStore {
  private listeners: Listener[] = [];

  private isBrowser() { return typeof window !== "undefined"; }

  private read<T>(key: string, fallback: T): T {
    if (!this.isBrowser()) return fallback;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  }

  private write(key: string, value: unknown) { localStorage.setItem(key, JSON.stringify(value)); }

  private init() {
    if (!this.isBrowser() || localStorage.getItem(K.USERS)) return;
    this.resetData();
  }

  private resetData() {
    const users = (sampleData.users as User[]).map((u) => ({ ...u, kyc_status: u.is_verified ? "APPROVED" : "NOT_SUBMITTED" }));
    this.write(K.USERS, users);
    this.write(K.PASSWORDS, Object.fromEntries(users.map((u) => [u.id, pwHash(u.email, DEMO_PASSWORD)])));
    this.write(K.TRUCKS, sampleData.trucks);
    const ships = sampleData.shipments as Shipment[];
    const trucks = sampleData.trucks as Truck[];
    // Pool numbers from the same formula as the engine, not the file
    const pools = (sampleData.pools as Pool[]).map((p) => {
      const t = trucks.find((x) => x.id === p.truck_id)!;
      const members = ships.filter((s) => p.shipment_ids.includes(s.id));
      const plan = planPool(t, members);
      members.forEach((s) => { s.allocated_cost = plan.shares[s.id]; });
      const waypoints = p.waypoints.map((w) => {
        const m = members.find((s) => (w.type === "PICKUP" && Math.abs(s.origin_lat - w.lat) < 1e-3 && Math.abs(s.origin_lng - w.lng) < 1e-3)
          || (w.type === "DROP" && Math.abs(s.dest_lat - w.lat) < 1e-3 && Math.abs(s.dest_lng - w.lng) < 1e-3));
        return m ? { ...w, shipment_id: m.id } : w;
      });
      return { ...p, waypoints, total_distance_km: round2(plan.km), total_trip_cost: plan.cost, current_weight_kg: plan.kg,
        current_volume_cbm: plan.cbm, weight_utilization_pct: plan.wPct, volume_utilization_pct: plan.vPct,
        overall_utilization_pct: plan.overall, co2_saved_kg: plan.co2, diesel_saved_litres: plan.diesel,
        shippers_count: new Set(members.map((s) => s.shipper_id)).size };
    });
    this.write(K.SHIPMENTS, ships);
    this.write(K.POOLS, pools);
    this.write(K.DISPUTES, sampleData.disputes);
    this.write(K.RATINGS, (sampleData.ratings as Rating[]).map((r) => ({ ...r, shipment_id: 101 })));
    this.write(K.NOTES, {});
    localStorage.removeItem(K.CURRENT);
  }

  public subscribe(l: Listener) {
    this.listeners.push(l);
    return () => { this.listeners = this.listeners.filter((x) => x !== l); };
  }

  private changed() { this.listeners.forEach((l) => l()); }

  private note(userId: number | undefined, title: string, message: string,
    type: NotificationItem["type"] = "INFO", channel: NotificationItem["channel"] = "WHATSAPP") {
    if (!userId) return;
    const all = this.read<Record<number, NotificationItem[]>>(K.NOTES, {});
    all[userId] = [{ id: `n-${Date.now()}-${Math.random()}`, timestamp: new Date().toISOString(), title, message, type, channel },
      ...(all[userId] || [])].slice(0, 25);
    this.write(K.NOTES, all);
  }

  private ok<T>(message: string, data?: T): Result<T> { this.changed(); return { ok: true, message, data }; }
  private fail<T>(message: string): Result<T> { return { ok: false, message }; }

  // ------------------------------------------------------------ reads

  public getUsers(): User[] { this.init(); return this.read<User[]>(K.USERS, sampleData.users as User[]); }
  public getCurrentUser(): User | null {
    const id = this.isBrowser() ? Number(localStorage.getItem(K.CURRENT) || 0) : 0;
    return this.getUsers().find((u) => u.id === id) || null;
  }
  public getTrucks(): Truck[] {
    this.init();
    const all = this.read<Truck[]>(K.TRUCKS, []);
    const me = this.getCurrentUser();
    const pools = this.read<Pool[]>(K.POOLS, []);
    const withLoad = all.map((t) => {
      const p = pools.find((x) => x.truck_id === t.id && ["OPEN", "OPTIMIZED", "LOCKED", "IN_TRANSIT"].includes(x.status));
      return { ...t, booked_weight_kg: p?.current_weight_kg || 0, booked_volume_cbm: p?.current_volume_cbm || 0 };
    });
    return me?.role === "TRANSPORTER" ? withLoad.filter((t) => t.transporter_id === me.id) : withLoad;
  }
  public getShipments(): Shipment[] {
    this.init();
    const me = this.getCurrentUser();
    const all = this.read<Shipment[]>(K.SHIPMENTS, []);
    if (!me) return [];
    if (me.role === "SHIPPER") return all.filter((s) => s.shipper_id === me.id);
    if (me.role === "TRANSPORTER") {
      const mine = new Set(this.getTrucks().map((t) => t.id));
      const poolIds = new Set(this.read<Pool[]>(K.POOLS, []).filter((p) => mine.has(p.truck_id)).map((p) => p.id));
      return all.filter((s) => s.pool_id && poolIds.has(s.pool_id)).map((s) => ({ ...s, delivery_otp: "" }));
    }
    return all;
  }
  public getPools(): Pool[] {
    this.init();
    const me = this.getCurrentUser();
    const all = this.read<Pool[]>(K.POOLS, []);
    if (me?.role === "TRANSPORTER") {
      const mine = new Set(this.getTrucks().map((t) => t.id));
      return all.filter((p) => mine.has(p.truck_id));
    }
    return all;
  }
  public getDisputes(): Dispute[] {
    const me = this.getCurrentUser();
    const all = this.read<Dispute[]>(K.DISPUTES, []);
    if (!me || me.role === "ADMIN") return all;
    const ids = new Set(this.getShipments().map((s) => s.id));
    return all.filter((d) => ids.has(d.shipment_id));
  }
  public getRatings(): Rating[] { return this.read<Rating[]>(K.RATINGS, []); }
  public getNotifications(): NotificationItem[] {
    const me = this.getCurrentUser();
    return me ? this.read<Record<number, NotificationItem[]>>(K.NOTES, {})[me.id] || [] : [];
  }

  // ------------------------------------------------------------ accounts

  public async login(email: string, password: string): Promise<Result<User>> {
    const u = this.getUsers().find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
    const pw = this.read<Record<number, string>>(K.PASSWORDS, {});
    if (!u || pw[u.id] !== pwHash(u.email, password)) return this.fail("Incorrect email or password");
    localStorage.setItem(K.CURRENT, String(u.id));
    return this.ok("Logged in", u);
  }

  public async register(d: { email: string; password: string; full_name: string; role: "SHIPPER" | "TRANSPORTER";
    company_name: string; phone: string; gst_number: string }): Promise<Result<User>> {
    const users = this.getUsers();
    if (users.some((u) => u.email.toLowerCase() === d.email.toLowerCase())) return this.fail("User with this email already exists");
    if (d.password.length < 6) return this.fail("Password must be at least 6 characters");
    const id = Math.max(0, ...users.map((u) => u.id)) + 1;
    const u: User = { id, email: d.email.toLowerCase(), full_name: d.full_name, role: d.role, company_name: d.company_name,
      phone: d.phone, gst_number: d.gst_number.toUpperCase(), is_verified: false, rating: 5, kyc_status: "NOT_SUBMITTED" };
    this.write(K.USERS, [...users, u]);
    this.write(K.PASSWORDS, { ...this.read(K.PASSWORDS, {}), [id]: pwHash(u.email, d.password) });
    localStorage.setItem(K.CURRENT, String(id));
    this.note(id, "Account Created", `Welcome, ${u.full_name}! Upload your GST certificate on your profile to get verified.`, "SUCCESS", "EMAIL");
    return this.ok("Account created", u);
  }

  public logout() { localStorage.removeItem(K.CURRENT); this.changed(); }

  private saveUser(id: number, changes: Partial<User>) {
    this.write(K.USERS, this.getUsers().map((u) => (u.id === id ? { ...u, ...changes } : u)));
  }

  public async updateProfile(changes: Partial<User>) {
    const me = this.getCurrentUser();
    if (!me) return this.fail("Log in first");
    this.saveUser(me.id, changes);
    return this.ok("Profile saved");
  }

  public async uploadKyc(name: string, doc: string, gst: string) {
    const me = this.getCurrentUser();
    if (!me) return this.fail("Log in first");
    const g = gst.trim().toUpperCase();
    if (g.length !== 15 || !/^[A-Z0-9]+$/.test(g)) return this.fail("A GSTIN is 15 letters and digits, e.g. 29ABCDE1234F1Z5");
    this.saveUser(me.id, { gst_number: g, kyc_document: doc, kyc_document_name: name, kyc_status: "PENDING", kyc_note: null });
    this.getUsers().filter((u) => u.role === "ADMIN").forEach((a) => this.note(a.id, "KYC To Review", `${me.company_name || me.full_name} uploaded ${name}.`));
    return this.ok("Document uploaded. An admin will review it.");
  }

  public async decideKyc(userId: number, approve: boolean, note?: string) {
    if (this.getCurrentUser()?.role !== "ADMIN") return this.fail("Only admins can do this");
    this.saveUser(userId, { is_verified: approve, kyc_status: approve ? "APPROVED" : "REJECTED", kyc_note: note || null });
    this.note(userId, approve ? "KYC Approved" : "KYC Rejected", approve ? "Your business is verified." : "Verification rejected.", approve ? "SUCCESS" : "WARNING", "EMAIL");
    return this.ok(approve ? "Business verified" : "Verification rejected");
  }

  // ------------------------------------------------------------ shipper

  private allShipments() { return this.read<Shipment[]>(K.SHIPMENTS, []); }
  private allPools() { return this.read<Pool[]>(K.POOLS, []); }
  private allTrucks() { return this.read<Truck[]>(K.TRUCKS, []); }

  public async createShipment(data: Partial<Shipment>): Promise<Result<{ shipment_id: number; status: string; options: number }>> {
    const me = this.getCurrentUser();
    if (!me || me.role === "TRANSPORTER") return this.fail("Only shippers can post shipments");
    const all = this.allShipments();
    const id = Math.max(100, ...all.map((s) => s.id)) + 1;
    const s = { ...data, id, shipper_id: me.id, pool_id: null, status: "POSTED", allocated_cost: null,
      created_at: new Date().toISOString(), delivery_otp: String(1000 + Math.floor(Math.random() * 9000)) } as Shipment;
    this.write(K.SHIPMENTS, [s, ...all]);
    const n = (await this.getBookingOptions(id)).data?.length || 0;
    if (n) this.write(K.SHIPMENTS, this.allShipments().map((x) => (x.id === id ? { ...x, status: "MATCHED" } : x)));
    this.note(me.id, "Shipment Posted", n ? `"${s.title}" posted. ${n} truck(s) on this route can take it.` : `"${s.title}" posted. No truck on this route yet.`, "SUCCESS", "SMS");
    return this.ok("Shipment posted", { shipment_id: id, status: n ? "MATCHED" : "POSTED", options: n });
  }

  public async getBookingOptions(shipmentId: number): Promise<Result<BookingOption[]>> {
    const s = this.allShipments().find((x) => x.id === shipmentId);
    if (!s || s.pool_id) return { ok: true, message: "", data: [] };
    const out: BookingOption[] = [];
    for (const t of this.allTrucks().filter((x) => x.is_active)) {
      if (!onCorridor(t, s)) continue;
      const pool = this.allPools().find((p) => p.truck_id === t.id && ["OPEN", "OPTIMIZED", "LOCKED", "IN_TRANSIT"].includes(p.status));
      if (pool && !["OPEN", "OPTIMIZED"].includes(pool.status)) continue;
      const members = [...this.allShipments().filter((x) => pool?.shipment_ids.includes(x.id)), s];
      if (!compatible(members)) continue;
      const plan = planPool(t, members);
      if (!plan.fits) continue;
      const solo = round2(shipmentKm(s) * t.rate_per_km);
      out.push({ truck_id: t.id, pool_id: pool?.id ?? null, pool_code: pool?.pool_code || "New pool",
        corridor_name: `${t.origin_city} → ${t.destination_city}`, truck_type: t.truck_type, registration_number: t.registration_number,
        driver_name: t.driver_name, is_return_trip: t.is_return_trip, departure: t.available_date,
        your_share: plan.shares[s.id], solo_cost: solo, saving: round2(Math.max(0, solo - plan.shares[s.id])),
        trip_cost: plan.cost, trip_km: round2(plan.km), shippers_after: new Set(members.map((m) => m.shipper_id)).size,
        fill_now_pct: pool?.overall_utilization_pct || 0, fill_after_pct: plan.overall, co2_saved_kg: plan.co2,
        market_price: round2(shipmentKm(s) * t.rate_per_km * Math.max(s.weight_kg / t.max_weight_kg, s.volume_cbm / t.max_volume_cbm)),
        market_multiplier: 1, market_factors: { note: "Offline mode: demand and urgency factors need the backend" } });
    }
    return { ok: true, message: "", data: out.sort((a, b) => a.your_share - b.your_share) };
  }

  public async bookPoolShare(shipmentId: number, truckId: number) {
    const me = this.getCurrentUser();
    if (!me?.is_verified) return this.fail("Your business (GST/KYC) is not verified yet, so you can't book.");
    const opt = (await this.getBookingOptions(shipmentId)).data?.find((o) => o.truck_id === truckId);
    if (!opt) return this.fail("This truck can't take the shipment any more. Pick another one.");
    const t = this.allTrucks().find((x) => x.id === truckId)!;
    let pools = this.allPools();
    let pool = opt.pool_id ? pools.find((p) => p.id === opt.pool_id)! : undefined;
    if (!pool) {
      const id = Math.max(0, ...pools.map((p) => p.id)) + 1;
      pool = { id, truck_id: t.id, pool_code: `POOL-${t.origin_city.slice(0, 3).toUpperCase()}-${t.destination_city.slice(0, 3).toUpperCase()}-${String(id).padStart(2, "0")}`,
        status: "OPTIMIZED", corridor_name: `${t.origin_city} → ${t.destination_city}`, total_distance_km: 0, total_trip_cost: 0,
        current_weight_kg: 0, current_volume_cbm: 0, weight_utilization_pct: 0, volume_utilization_pct: 0, overall_utilization_pct: 0,
        co2_saved_kg: 0, diesel_saved_litres: 0, shippers_count: 0, shipment_ids: [], waypoints: [] };
      pools = [...pools, pool];
    }
    const ids = [...pool.shipment_ids, shipmentId];
    const members = this.allShipments().filter((x) => ids.includes(x.id));
    const plan = planPool(t, members);
    const wps: Waypoint[] = [
      ...members.map((m, i) => ({ name: `${m.origin_address} (Pickup ${i + 1})`, lat: m.origin_lat, lng: m.origin_lng, type: "PICKUP" as const, completed: false, shipment_id: m.id })),
      { name: `${t.origin_city}–${t.destination_city} highway checkpoint`, lat: (t.origin_lat + t.dest_lat) / 2, lng: (t.origin_lng + t.dest_lng) / 2, type: "CHECKPOINT", completed: false },
      ...members.map((m, i) => ({ name: `${m.destination_address} (Drop ${i + 1})`, lat: m.dest_lat, lng: m.dest_lng, type: "DROP" as const, completed: false, shipment_id: m.id })),
    ];
    const updated: Pool = { ...pool, status: "OPTIMIZED", shipment_ids: ids, total_distance_km: round2(plan.km), total_trip_cost: plan.cost,
      current_weight_kg: plan.kg, current_volume_cbm: plan.cbm, weight_utilization_pct: plan.wPct, volume_utilization_pct: plan.vPct,
      overall_utilization_pct: plan.overall, co2_saved_kg: plan.co2, diesel_saved_litres: plan.diesel,
      shippers_count: new Set(members.map((m) => m.shipper_id)).size,
      waypoints: wps.map((w) => ({ ...w, completed: pool!.waypoints.some((o) => o.name === w.name && o.completed) })) };
    this.write(K.POOLS, pools.map((p) => (p.id === updated.id ? updated : p)));
    this.write(K.SHIPMENTS, this.allShipments().map((x) => (ids.includes(x.id)
      ? { ...x, pool_id: updated.id, status: "POOLED", allocated_cost: plan.shares[x.id],
          eway_bill_number: x.eway_bill_number || `28${String((x.id * 7919 + 104729) % 1e10).padStart(10, "0")}` } : x)));
    this.note(me.id, "Pool Booked", `Shipment #${shipmentId} booked into ${updated.pool_code}. Your share: ₹${plan.shares[shipmentId].toLocaleString("en-IN")}`, "SUCCESS", "SMS");
    this.note(t.transporter_id, "New Load Booked", `Shipment #${shipmentId} joined ${updated.pool_code}.`, "SUCCESS", "WHATSAPP");
    return this.ok("Booked! Your share is saved and the transporter has been told.");
  }

  public async addRating(d: { shipment_id: number; rating: number; comment: string }) {
    const me = this.getCurrentUser();
    const s = this.allShipments().find((x) => x.id === d.shipment_id);
    if (!me || !s?.pool_id) return this.fail("This shipment never went on a truck");
    const pool = this.allPools().find((p) => p.id === s.pool_id)!;
    const t = this.allTrucks().find((x) => x.id === pool.truck_id)!;
    let to: number;
    if (me.id === s.shipper_id) {
      if (s.status !== "DELIVERED") return this.fail("You can rate the transporter once the shipment is delivered");
      to = t.transporter_id;
    } else if (me.id === t.transporter_id) to = s.shipper_id;
    else return this.fail("Only the shipper and the transporter of this trip can rate it");
    const all = this.getRatings();
    if (all.some((r) => r.shipment_id === s.id && r.from_user_id === me.id)) return this.fail("You have already rated this shipment");
    const r: Rating = { id: Math.max(0, ...all.map((x) => x.id)) + 1, pool_id: pool.id, shipment_id: s.id, from_user_id: me.id,
      to_user_id: to, rating: d.rating, comment: d.comment, created_at: new Date().toISOString() };
    const next = [r, ...all];
    this.write(K.RATINGS, next);
    const mine = next.filter((x) => x.to_user_id === to);
    this.saveUser(to, { rating: Number((mine.reduce((a, x) => a + x.rating, 0) / mine.length).toFixed(2)) });
    this.note(to, "New Review", `You got a ${d.rating}-star review for shipment #${s.id}.`, "SUCCESS");
    return this.ok("Thank you! Rating saved.");
  }

  public async createDispute(d: { shipment_id: number; claim_type: string; claimed_amount: number; description: string; photo_url?: string }) {
    const me = this.getCurrentUser();
    const s = this.allShipments().find((x) => x.id === d.shipment_id);
    if (!me || !s || s.shipper_id !== me.id) return this.fail("This shipment belongs to another shipper");
    const all = this.read<Dispute[]>(K.DISPUTES, []);
    const pool = this.allPools().find((p) => p.id === s.pool_id);
    const t = pool && this.allTrucks().find((x) => x.id === pool.truck_id);
    const tu = t && this.getUsers().find((u) => u.id === t.transporter_id);
    const dispute: Dispute = { id: Math.max(0, ...all.map((x) => x.id)) + 1, pool_id: s.pool_id ?? null, shipment_id: s.id,
      shipper_name: me.company_name || me.full_name, transporter_name: tu ? tu.company_name || tu.full_name : "Not assigned",
      claim_type: d.claim_type, claimed_amount: d.claimed_amount, description: d.description, photo_url: d.photo_url,
      status: "UNDER_INVESTIGATION", created_at: new Date().toISOString(), admin_notes: "Claim received. Under review by the operations desk." };
    this.write(K.DISPUTES, [dispute, ...all]);
    this.note(me.id, "Dispute Raised", `Claim #${dispute.id} sent to admin.`, "WARNING", "EMAIL");
    return this.ok("Claim registered. The admin desk has been told.");
  }

  public async getInvoice(shipmentId: number): Promise<Result<Invoice>> {
    const s = this.allShipments().find((x) => x.id === shipmentId);
    if (!s) return this.fail("Shipment not found");
    const pool = this.allPools().find((p) => p.id === s.pool_id) || null;
    const truck = pool ? this.allTrucks().find((t) => t.id === pool.truck_id) || null : null;
    const freight = round2(s.allocated_cost || 0);
    const insurance = s.has_insurance ? round2((s.declared_value || 0) * INSURANCE_RATE) : 0;
    const cgst = round2((freight * GST_RATE) / 2);
    return { ok: true, message: "", data: {
      invoice_number: `PS-INV-${String(s.id).padStart(5, "0")}`,
      eway_bill_number: s.eway_bill_number || `28${String((s.id * 7919 + 104729) % 1e10).padStart(10, "0")}`,
      date: s.delivered_at || new Date().toISOString(), shipment: s,
      shipper: this.getUsers().find((u) => u.id === s.shipper_id)!,
      transporter: truck ? this.getUsers().find((u) => u.id === truck.transporter_id) || null : null, truck,
      pool: pool ? { pool_code: pool.pool_code, corridor_name: pool.corridor_name, split_method: "space", trip_cost: pool.total_trip_cost, shippers: pool.shipment_ids.length } : null,
      amounts: { freight, insurance, cgst, sgst: cgst, total: round2(freight + insurance + 2 * cgst) },
    } };
  }

  // ------------------------------------------------------------ transporter

  public async createTruck(data: Partial<Truck>) {
    const me = this.getCurrentUser();
    if (!me || me.role === "SHIPPER") return this.fail("Only transporters can list trucks");
    const all = this.allTrucks();
    const t = { ...data, id: Math.max(0, ...all.map((x) => x.id)) + 1, transporter_id: me.id, booked_weight_kg: 0, booked_volume_cbm: 0, is_active: true } as Truck;
    this.write(K.TRUCKS, [...all, t]);
    this.note(me.id, "Truck Registered", `${t.registration_number} listed for ${t.origin_city} → ${t.destination_city}.`, "SUCCESS");
    return this.ok("Truck listed");
  }

  public async updatePoolStatus(poolId: number, status: Pool["status"]) {
    const pool = this.allPools().find((p) => p.id === poolId);
    if (!pool) return this.fail("Pool not found");
    const allowed: Record<string, string[]> = { LOCKED: ["OPEN", "OPTIMIZED"], IN_TRANSIT: ["LOCKED"], COMPLETED: ["IN_TRANSIT"] };
    if (!(allowed[status] || []).includes(pool.status)) return this.fail(`A pool can't go from ${pool.status} to ${status}`);
    const ships = this.allShipments();
    if (status === "COMPLETED") {
      const left = ships.filter((s) => pool.shipment_ids.includes(s.id) && s.status !== "DELIVERED").map((s) => s.id);
      if (left.length) return this.fail(`Shipments ${left.join(", ")} still need proof of delivery (OTP + signature/photo)`);
    }
    const waypoints = status === "IN_TRANSIT" ? pool.waypoints.map((w) => (w.type === "PICKUP" ? { ...w, completed: true } : w)) : pool.waypoints;
    this.write(K.POOLS, this.allPools().map((p) => (p.id === poolId ? { ...p, status, waypoints } : p)));
    if (status === "IN_TRANSIT") this.write(K.SHIPMENTS, ships.map((s) => (pool.shipment_ids.includes(s.id) ? { ...s, status: "IN_TRANSIT" } : s)));
    ships.filter((s) => pool.shipment_ids.includes(s.id)).forEach((s) => this.note(s.shipper_id, "Pool Status Updated", `${pool.pool_code} is now ${status}.`));
    return this.ok(`Pool is now ${status}`);
  }

  public async updateWaypoint(poolId: number, idx: number, completed: boolean) {
    const pool = this.allPools().find((p) => p.id === poolId);
    if (!pool?.waypoints[idx]) return this.fail("No such stop");
    if (pool.waypoints[idx].type === "DROP" && completed) return this.fail("Drops are ticked by proof of delivery (OTP), not by hand");
    const waypoints = pool.waypoints.map((w, i) => (i === idx ? { ...w, completed } : w));
    this.write(K.POOLS, this.allPools().map((p) => (p.id === poolId ? { ...p, waypoints } : p)));
    return this.ok("Stop updated");
  }

  public async verifyOtpAndDeliver(shipmentId: number, otp: string, signature?: string, photo?: string) {
    const me = this.getCurrentUser();
    if (!me || me.role === "SHIPPER") return this.fail("Only the transporter (driver) marks a delivery");
    const s = this.allShipments().find((x) => x.id === shipmentId);
    const pool = s && this.allPools().find((p) => p.id === s.pool_id);
    if (!s || !pool) return this.fail("This shipment isn't on a truck yet");
    if (s.status === "DELIVERED") return this.fail("Already delivered");
    if (pool.status !== "IN_TRANSIT") return this.fail("Start the trip (In Transit) before marking deliveries");
    if (otp.trim() !== s.delivery_otp) return this.fail("Wrong delivery OTP. Ask the receiver for the 4-digit code sent to the shipper.");
    if (!signature && !photo) return this.fail("Add the receiver's signature or an unloading photo as proof");
    const ships = this.allShipments().map((x) => (x.id === shipmentId
      ? { ...x, status: "DELIVERED" as const, delivered_at: new Date().toISOString(), proof_signature: signature, proof_photo: photo } : x));
    this.write(K.SHIPMENTS, ships);
    const done = ships.filter((x) => pool.shipment_ids.includes(x.id)).every((x) => x.status === "DELIVERED");
    const waypoints = pool.waypoints.map((w) => (w.type === "DROP" && w.shipment_id === shipmentId ? { ...w, completed: true } : w));
    this.write(K.POOLS, this.allPools().map((p) => (p.id === pool.id ? { ...p, waypoints, status: done ? "COMPLETED" : p.status } : p)));
    this.note(s.shipper_id, "Consignment Delivered", `Shipment #${s.id} delivered with OTP check.`, "SUCCESS", "SMS");
    return this.ok("Proof of delivery saved. Shipment marked DELIVERED.");
  }

  // ------------------------------------------------------------ admin

  public async updateDisputeStatus(id: number, status: Dispute["status"], notes?: string) {
    const all = this.read<Dispute[]>(K.DISPUTES, []);
    this.write(K.DISPUTES, all.map((d) => (d.id === id ? { ...d, status, admin_notes: notes || d.admin_notes } : d)));
    return this.ok(`Claim is now ${status}`);
  }

  public async getAnalytics(): Promise<Analytics> {
    const pools = this.allPools(), ships = this.allShipments(), trucks = this.allTrucks();
    const routes: Record<string, { shipments: number; pools: number; co2_saved_kg: number }> = {};
    let saved = 0, freight = 0;
    for (const p of pools) {
      const t = trucks.find((x) => x.id === p.truck_id)!;
      const key = `${t.origin_city} → ${t.destination_city}`;
      routes[key] = routes[key] || { shipments: 0, pools: 0, co2_saved_kg: 0 };
      routes[key].pools += 1; routes[key].shipments += p.shipment_ids.length; routes[key].co2_saved_kg += p.co2_saved_kg;
      for (const s of ships.filter((x) => p.shipment_ids.includes(x.id))) {
        saved += Math.max(0, shipmentKm(s) * t.rate_per_km - (s.allocated_cost || 0));
        freight += s.allocated_cost || 0;
      }
    }
    const co2 = pools.reduce((a, p) => a + p.co2_saved_kg, 0);
    return {
      platform_metrics: { total_pools: pools.length, total_shipments_pooled: ships.filter((s) => s.pool_id).length,
        active_trucks: trucks.length, average_truck_utilization_pct: round2(pools.reduce((a, p) => a + p.overall_utilization_pct, 0) / (pools.length || 1)),
        money_saved_inr: round2(saved), freight_booked_inr: round2(freight) },
      top_routes: Object.entries(routes).map(([route, v]) => ({ route, ...v })).sort((a, b) => b.shipments - a.shipments),
      monthly: [],
      environmental_impact: { total_co2_saved_kg: round2(co2), total_diesel_saved_litres: round2(pools.reduce((a, p) => a + p.diesel_saved_litres, 0)),
        equivalent_trees_planted: round2(co2 / 21.77) },
    };
  }

  public async resetToSample() {
    this.resetData();
    return this.ok("Sample data loaded again");
  }
}

export const offline = new OfflineStore();
