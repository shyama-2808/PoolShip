/**
 * PoolShip data store used by every page.
 *
 * LIVE mode (backend running): you log in with email + password, the token is kept in
 * localStorage, and all data comes from the FastAPI backend (GET /portal/state). Every
 * action (post shipment, book a share, deliver, rate, ...) is a backend call, so cost
 * shares, fill %, CO2 and statuses are the engine's numbers. The store refreshes every
 * few seconds so two browser windows (e.g. shipper + transporter) stay in sync.
 *
 * OFFLINE mode (backend not reachable): the same pages keep working on the sample data
 * in this browser (offlineStore.ts), so a demo never shows a blank page. A banner says so.
 *
 * Pages read with the get* methods (instant, from the cache) and subscribe() to changes;
 * actions are async and return { ok, message }.
 */
import { fetchApi, API_BASE_URL } from "./api";
import { offline } from "./offlineStore";
import type {
  User, Truck, Shipment, Pool, Dispute, Rating, NotificationItem, BookingOption, Invoice, Analytics, Result,
} from "./types";

export type { User, Truck, Shipment, Pool, Waypoint, Dispute, Rating, NotificationItem, BookingOption, Invoice, Analytics, Result } from "./types";

type Listener = () => void;
type Mode = "checking" | "live" | "offline";
type Lang = "en" | "hi" | "kn";

const TOKEN_KEY = "poolship_token";
const LANG_KEY = "poolship_language";
const REFRESH_MS = 8000;

interface State {
  user: User | null;
  users: User[];
  trucks: Truck[];
  shipments: Shipment[];
  pools: Pool[];
  disputes: Dispute[];
  ratings: Rating[];
  notifications: NotificationItem[];
}

const EMPTY: State = { user: null, users: [], trucks: [], shipments: [], pools: [], disputes: [], ratings: [], notifications: [] };

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

class DataStore {
  private listeners: Listener[] = [];
  private state: State = EMPTY;
  private timer: ReturnType<typeof setInterval> | null = null;
  public mode: Mode = "checking";
  public ready = false;

  constructor() {
    if (typeof window !== "undefined") {
      this.start();
    }
  }

  // ------------------------------------------------------------ plumbing

  private isBrowser() {
    return typeof window !== "undefined";
  }

  private get token(): string | null {
    return this.isBrowser() ? localStorage.getItem(TOKEN_KEY) : null;
  }

  private authHeaders(): Record<string, string> {
    const t = this.token;
    return t ? { Authorization: `Bearer ${t}` } : {};
  }

  private api<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    return fetchApi<T>(endpoint, { ...options, headers: { ...this.authHeaders(), ...(options.headers || {}) } });
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  private async start() {
    try {
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(API_BASE_URL.replace(/\/api\/v1\/?$/, "") + "/health", { signal: ctrl.signal });
      clearTimeout(timeout);
      this.mode = res.ok ? "live" : "offline";
    } catch {
      this.mode = "offline";
    }
    if (this.mode === "live") {
      await this.refresh();
      this.timer = setInterval(() => {
        if (this.token && document.visibilityState === "visible") this.refresh();
      }, REFRESH_MS);
    } else {
      offline.subscribe(() => this.notify());
    }
    this.ready = true;
    this.notify();
  }

  /** Reload everything the logged-in user may see from the backend. */
  public async refresh(): Promise<void> {
    if (this.mode !== "live") return;
    if (!this.token) {
      this.state = EMPTY;
      this.notify();
      return;
    }
    try {
      this.state = await this.api<State>("/portal/state");
    } catch (e) {
      if (/log in|Token|Not logged in|no longer exists/i.test(errMsg(e))) {
        localStorage.removeItem(TOKEN_KEY);
        this.state = EMPTY;
      }
    }
    this.notify();
  }

  private async act<T = unknown>(fn: () => Promise<T>, okMessage: string): Promise<Result<T>> {
    try {
      const data = await fn();
      await this.refresh();
      return { ok: true, message: okMessage, data };
    } catch (e) {
      return { ok: false, message: errMsg(e) };
    }
  }

  private body(data: unknown): RequestInit {
    return { method: "POST", body: JSON.stringify(data) };
  }

  // ------------------------------------------------------------ reads (instant)

  public isLive() { return this.mode === "live"; }
  public getCurrentUser(): User | null { return this.mode === "offline" ? offline.getCurrentUser() : this.state.user; }
  public getUsers(): User[] { return this.mode === "offline" ? offline.getUsers() : this.state.users; }
  public getUserById(id: number) { return this.getUsers().find((u) => u.id === id); }
  public getTrucks(): Truck[] { return this.mode === "offline" ? offline.getTrucks() : this.state.trucks; }
  public getTruckById(id: number) { return this.getTrucks().find((t) => t.id === id); }
  public getShipments(): Shipment[] { return this.mode === "offline" ? offline.getShipments() : this.state.shipments; }
  public getShipmentById(id: number) { return this.getShipments().find((s) => s.id === id); }
  public getPools(): Pool[] { return this.mode === "offline" ? offline.getPools() : this.state.pools; }
  public getPoolById(id: number) { return this.getPools().find((p) => p.id === id); }
  public getDisputes(): Dispute[] { return this.mode === "offline" ? offline.getDisputes() : this.state.disputes; }
  public getRatings(): Rating[] { return this.mode === "offline" ? offline.getRatings() : this.state.ratings; }
  public getNotifications(): NotificationItem[] {
    return this.mode === "offline" ? offline.getNotifications() : this.state.notifications;
  }

  public getUserRatings(userId: number): { ratings: Rating[]; average: number; count: number } {
    const list = this.getRatings().filter((r) => r.to_user_id === userId);
    if (list.length === 0) {
      return { ratings: [], average: this.getUserById(userId)?.rating ?? 5.0, count: 0 };
    }
    const avg = Number((list.reduce((a, r) => a + r.rating, 0) / list.length).toFixed(1));
    return { ratings: list, average: avg, count: list.length };
  }

  // ------------------------------------------------------------ language (kept in the browser)

  public getLanguage(): Lang {
    if (!this.isBrowser()) return "en";
    return (localStorage.getItem(LANG_KEY) as Lang) || "en";
  }

  public setLanguage(lang: Lang) {
    if (!this.isBrowser()) return;
    localStorage.setItem(LANG_KEY, lang);
    this.notify();
  }

  // ------------------------------------------------------------ accounts

  public async login(email: string, password: string): Promise<Result<User>> {
    if (this.mode === "offline") return offline.login(email, password);
    try {
      const res = await fetchApi<{ access_token: string }>("/auth/login", this.body({ email, password }));
      localStorage.setItem(TOKEN_KEY, res.access_token);
      await this.refresh();
      return { ok: true, message: "Logged in", data: this.state.user || undefined };
    } catch (e) {
      return { ok: false, message: errMsg(e) };
    }
  }

  public async register(data: {
    email: string; password: string; full_name: string; role: "SHIPPER" | "TRANSPORTER";
    company_name: string; phone: string; gst_number: string;
  }): Promise<Result<User>> {
    if (this.mode === "offline") return offline.register(data);
    try {
      await fetchApi("/auth/register", this.body(data));
    } catch (e) {
      return { ok: false, message: errMsg(e) };
    }
    return this.login(data.email, data.password);
  }

  public logout() {
    if (this.mode === "offline") {
      offline.logout();
      return;
    }
    localStorage.removeItem(TOKEN_KEY);
    this.state = EMPTY;
    this.notify();
  }

  public async updateProfile(changes: Partial<Pick<User, "full_name" | "company_name" | "phone" | "gst_number">>) {
    if (this.mode === "offline") return offline.updateProfile(changes);
    return this.act(() => this.api("/auth/me", { method: "PATCH", body: JSON.stringify(changes) }), "Profile saved");
  }

  public async uploadKyc(documentName: string, document: string, gstNumber: string) {
    if (this.mode === "offline") return offline.uploadKyc(documentName, document, gstNumber);
    return this.act(() => this.api("/portal/kyc", this.body({ document_name: documentName, document, gst_number: gstNumber })),
      "Document uploaded. An admin will review it.");
  }

  public async decideKyc(userId: number, approve: boolean, note?: string) {
    if (this.mode === "offline") return offline.decideKyc(userId, approve, note);
    return this.act(() => this.api(`/portal/users/${userId}/kyc`, this.body({ approve, note })),
      approve ? "Business verified" : "Verification rejected");
  }

  // ------------------------------------------------------------ shipper

  public async createShipment(data: Partial<Shipment>): Promise<Result<{ shipment_id: number; status: string; options: number }>> {
    if (this.mode === "offline") return offline.createShipment(data);
    return this.act(() => this.api("/portal/shipments", this.body(data)), "Shipment posted");
  }

  public async getBookingOptions(shipmentId: number): Promise<Result<BookingOption[]>> {
    if (this.mode === "offline") return offline.getBookingOptions(shipmentId);
    try {
      return { ok: true, message: "", data: await this.api<BookingOption[]>(`/portal/shipments/${shipmentId}/options`) };
    } catch (e) {
      return { ok: false, message: errMsg(e), data: [] };
    }
  }

  public async bookPoolShare(shipmentId: number, truckId: number) {
    if (this.mode === "offline") return offline.bookPoolShare(shipmentId, truckId);
    return this.act(() => this.api(`/portal/shipments/${shipmentId}/book`, this.body({ truck_id: truckId })),
      "Booked! Your share is saved and the transporter has been told.");
  }

  public async addRating(data: { shipment_id: number; rating: number; comment: string }) {
    if (this.mode === "offline") return offline.addRating(data);
    return this.act(() => this.api("/portal/ratings", this.body(data)), "Thank you! Rating saved.");
  }

  public async createDispute(data: { shipment_id: number; claim_type: string; claimed_amount: number; description: string; photo_url?: string }) {
    if (this.mode === "offline") return offline.createDispute(data);
    return this.act(() => this.api("/portal/disputes", this.body(data)), "Claim registered. The admin desk has been told.");
  }

  public async getInvoice(shipmentId: number): Promise<Result<Invoice>> {
    if (this.mode === "offline") return offline.getInvoice(shipmentId);
    try {
      return { ok: true, message: "", data: await this.api<Invoice>(`/portal/shipments/${shipmentId}/invoice`) };
    } catch (e) {
      return { ok: false, message: errMsg(e) };
    }
  }

  // ------------------------------------------------------------ transporter

  public async createTruck(data: Partial<Truck>) {
    if (this.mode === "offline") return offline.createTruck(data);
    return this.act(() => this.api("/portal/trucks", this.body(data)), "Truck listed");
  }

  public async updatePoolStatus(poolId: number, status: Pool["status"]) {
    if (this.mode === "offline") return offline.updatePoolStatus(poolId, status);
    return this.act(() => this.api(`/portal/pools/${poolId}/status`, this.body({ status })), `Pool is now ${status}`);
  }

  public async updateWaypoint(poolId: number, index: number, completed: boolean) {
    if (this.mode === "offline") return offline.updateWaypoint(poolId, index, completed);
    return this.act(() => this.api(`/portal/pools/${poolId}/waypoints/${index}`, this.body({ completed })), "Stop updated");
  }

  public async verifyOtpAndDeliver(shipmentId: number, otp: string, signature?: string, photo?: string) {
    if (this.mode === "offline") return offline.verifyOtpAndDeliver(shipmentId, otp, signature, photo);
    return this.act(() => this.api(`/portal/shipments/${shipmentId}/deliver`, this.body({ otp, signature, photo })),
      "Proof of delivery saved. Shipment marked DELIVERED.");
  }

  // ------------------------------------------------------------ admin

  public async updateDisputeStatus(id: number, status: Dispute["status"], adminNotes?: string) {
    if (this.mode === "offline") return offline.updateDisputeStatus(id, status, adminNotes);
    return this.act(() => this.api(`/portal/disputes/${id}`, { method: "PATCH", body: JSON.stringify({ status, admin_notes: adminNotes }) }),
      `Claim is now ${status}`);
  }

  /** Delay prediction for a pool (backend only): ETA per drop and a late / at risk / on time flag. */
  public async getEta(poolId: number): Promise<any | null> {
    if (this.mode !== "live") return null;
    try {
      return await fetchApi(`/pools/${poolId}/eta`);
    } catch {
      return null;
    }
  }

  public async getAnalytics(): Promise<Analytics | null> {
    if (this.mode === "offline") return offline.getAnalytics();
    try {
      return await fetchApi<Analytics>("/analytics/summary");
    } catch {
      return null;
    }
  }

  public async resetToSample() {
    if (this.mode === "offline") return offline.resetToSample();
    return this.act(() => this.api("/portal/admin/reset-demo", { method: "POST" }), "Demo data loaded again");
  }
}

export const store = new DataStore();
