"use client";

import { useT } from "@/lib/useStore";
import { useEffect, useState } from "react";
import Link from "next/link";
import { 
  Truck, 
  Plus, 
  MapPin, 
  Gauge, 
  CheckCircle2, 
  AlertTriangle,
  RotateCcw,
  IndianRupee,
  Layers,
  Phone,
  Navigation,
  ArrowRight,
  ShieldCheck,
  PackageCheck,
  Star,
  Lock,
  Loader2
} from "lucide-react";
import { store, Truck as TruckType, Pool, Shipment, User } from "@/lib/store";
import { geocode } from "@/lib/geo";

const ACTIVE = ["OPEN", "OPTIMIZED", "LOCKED", "IN_TRANSIT"];
const inr = (x: number) => `₹${Math.round(x).toLocaleString("en-IN")}`;
import { translations, Locale } from "@/locales/translations";
import PageGuide from "@/components/layout/PageGuide";

import { useTx } from "@/lib/i18n";
export default function TransporterDashboard() {
  const tx = useTx();
  const tt = useT();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [trucks, setTrucks] = useState<TruckType[]>([]);
  const [pools, setPools] = useState<Pool[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [lang, setLang] = useState<Locale>("en");

  const [showAddTruckModal, setShowAddTruckModal] = useState(false);
  const [ratingShipment, setRatingShipment] = useState<Shipment | null>(null);
  const [starCount, setStarCount] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingError, setRatingError] = useState("");
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const flash = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 5000);
  };

  // Form state for adding new truck
  const [newTruckData, setNewTruckData] = useState({
    truck_type: "14ft Eicher Canter",
    registration_number: "KA-04-MK-9901",
    max_weight_kg: 4000,
    max_volume_cbm: 16.0,
    length_cm: 420,
    width_cm: 200,
    height_cm: 200,
    origin_city: "Bangalore",
    origin_lat: 12.9716,
    origin_lng: 77.5946,
    destination_city: "Hyderabad",
    dest_lat: 17.3850,
    dest_lng: 78.4867,
    available_date: new Date(Date.now() + 2 * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16),
    rate_per_km: 36,
    driver_name: "Raghavendra Rao",
    driver_phone: "+91 94490 88776",
    is_return_trip: false,
  });

  useEffect(() => {
    const update = () => {
      setCurrentUser(store.getCurrentUser());
      setTrucks(store.getTrucks());
      setPools(store.getPools());
      setShipments(store.getShipments());
      setLang(store.getLanguage());
    };
    update();
    const unsub = store.subscribe(update);
    return () => unsub();
  }, []);

  const t = translations[lang] || translations.en;

  const handleCreateTruck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setBusy(true);
    // Typing a city moves its map point (built-in list of places, then OpenStreetMap)
    const o = await geocode(newTruckData.origin_city);
    const d = await geocode(newTruckData.destination_city);
    if (!o || !d) {
      setBusy(false);
      flash(false, tx("Couldn't find {place} on the map.", { place: !o ? newTruckData.origin_city : newTruckData.destination_city }));
      return;
    }
    const res = await store.createTruck({
      truck_type: newTruckData.truck_type,
      registration_number: newTruckData.registration_number,
      max_weight_kg: Number(newTruckData.max_weight_kg),
      max_volume_cbm: Number(newTruckData.max_volume_cbm),
      length_cm: Number(newTruckData.length_cm),
      width_cm: Number(newTruckData.width_cm),
      height_cm: Number(newTruckData.height_cm),
      origin_city: newTruckData.origin_city,
      origin_lat: o.lat,
      origin_lng: o.lng,
      destination_city: newTruckData.destination_city,
      dest_lat: d.lat,
      dest_lng: d.lng,
      available_date: new Date(newTruckData.available_date).toISOString(),
      rate_per_km: Number(newTruckData.rate_per_km),
      driver_name: newTruckData.driver_name,
      driver_phone: newTruckData.driver_phone,
      is_return_trip: newTruckData.is_return_trip,
    });
    setBusy(false);
    if (!res.ok) return flash(false, res.message);
    setShowAddTruckModal(false);
    flash(true, tx("Truck listed on {from} → {to}. Shippers on this route can book it now.", { from: newTruckData.origin_city, to: newTruckData.destination_city }));
  };

  const handleSubmitShipperRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !ratingShipment) return;
    const res = await store.addRating({
      shipment_id: ratingShipment.id,
      rating: starCount,
      comment: ratingComment || "Punctual handover and packaging compliant with highway cargo standards.",
    });
    if (!res.ok) {
      setRatingError(res.message);
      return;
    }
    setRatingShipment(null);
    setRatingComment("");
    setRatingError("");
    setStarCount(5);
    flash(true, tx("Review saved to the shipper's profile."));
  };

  const handleUpdateStatus = async (poolId: number, status: Pool["status"]) => {
    const res = await store.updatePoolStatus(poolId, status);
    flash(res.ok, res.message);
  };

  const handleToggleWaypoint = async (poolId: number, idx: number, completed: boolean) => {
    const res = await store.updateWaypoint(poolId, idx, completed);
    if (!res.ok) flash(false, res.message);
  };

  const myTrucks = trucks.filter((tr) => currentUser?.role === "ADMIN" || tr.transporter_id === currentUser?.id);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="page-header accent-indigo flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="icon-tile bg-gradient-to-br from-indigo-500 to-violet-600 text-white p-2 rounded-xl">
                <Truck className="w-5 h-5" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900">{t.transporterHub}</h1>
            <span className="text-xs bg-indigo-100 text-indigo-800 font-bold px-2.5 py-0.5 rounded-full">
              {tx("Fleet Operations")}
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {tx("Transporter:")} <span className="font-semibold text-slate-800">{currentUser?.company_name || currentUser?.full_name}</span> {tx("· Earn from the empty space in your truck.")}
          </p>
        </div>

        {toast && (
          <div className={`w-full p-3 rounded-xl text-sm border ${toast.ok ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-800"}`}>
            {toast.text}
          </div>
        )}

        <button
          onClick={() => setShowAddTruckModal(true)}
          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-xl text-sm shadow transition flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> {t.listTruck}
        </button>
      </div>

      <PageGuide id="transporter" accent="indigo" steps={[
        { title: "List your truck", text: "Press List Truck / Route and add your route and date." },
        { title: "Let it fill up", text: "Shippers book space. Press Lock Pool when you're ready." },
        { title: "Drive & deliver", text: "Start the trip, tick each stop, enter the receiver's OTP." },
      ]} />

      {/* Fleet Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        {myTrucks.length === 0 && (
          <div className="lg:col-span-2 bg-white p-8 rounded-2xl border border-slate-200 text-center text-slate-500 text-sm">
            {tx("You haven't listed a truck yet. Click \"")}{t.listTruck}{tx("\" to add one.")}
          </div>
        )}
        {myTrucks.map((truck) => {
          // The truck's current trip, or its last finished one
          const truckPools = pools.filter((p) => p.truck_id === truck.id);
          const pool = truckPools.find((p) => ACTIVE.includes(p.status)) || truckPools[truckPools.length - 1];
          const pooledShipments = pool ? shipments.filter((s) => pool.shipment_ids.includes(s.id)) : [];
          const allDelivered = pooledShipments.length > 0 && pooledShipments.every((s) => s.status === "DELIVERED");
          const weightPct = Math.round((truck.booked_weight_kg / truck.max_weight_kg) * 100);
          const volPct = Math.round((truck.booked_volume_cbm / truck.max_volume_cbm) * 100);
          const isHighFill = weightPct >= 75 || volPct >= 75;

          return (
            <div key={truck.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">{truck.truck_type}</span>
                      {truck.is_return_trip && (
                        <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded flex items-center gap-1">
                          <RotateCcw className="w-3 h-3 text-amber-600" /> {tx("Return Run")}
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mt-0.5">{truck.registration_number}</h3>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <Phone className="w-3 h-3 text-slate-400" /> {tx("Driver:")} <strong>{truck.driver_name}</strong> ({truck.driver_phone})
                    </p>
                  </div>

                  <div className="text-right">
                    <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                      pool?.status === "IN_TRANSIT" ? "bg-amber-100 text-amber-800" :
                      pool?.status === "LOCKED" ? "bg-indigo-100 text-indigo-800" :
                      pool?.status === "COMPLETED" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                    }`}>
                      {tx((pool?.status || "OPEN").replace(/_/g, " "))}
                    </span>
                    <p className="text-[11px] text-slate-400 mt-1">₹{truck.rate_per_km}{tx("/km")}</p>
                  </div>
                </div>

                {/* Corridor Info */}
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-sky-500" />
                    <span className="font-bold text-slate-800">{truck.origin_city} → {truck.destination_city}</span>
                  </div>
                  <span className="text-slate-500">{tx("Departure:")} {new Date(truck.available_date).toLocaleDateString("en-IN")}</span>
                </div>

                {/* Live Fill Meter (Feature 3) */}
                <div className="space-y-2 bg-indigo-50/50 p-4 rounded-xl border border-indigo-100">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Gauge className="w-4 h-4 text-indigo-600" /> {tx("Cargo Fill Rate:")}
                    </span>
                    <span className={`font-black ${isHighFill ? "text-emerald-600" : "text-indigo-600"}`}>
                      {Math.max(weightPct, volPct)}{tx("% Occupied")}
                    </span>
                  </div>

                  <div className="w-full bg-slate-200 h-3 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isHighFill ? "bg-gradient-to-r from-emerald-500 to-teal-400" : "bg-gradient-to-r from-indigo-600 to-violet-400"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(weightPct, volPct))}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-2 text-[11px] text-slate-600 pt-1">
                    <span>{tx("Weight:")} <strong>{truck.booked_weight_kg}</strong> / {truck.max_weight_kg} {tx("kg")}</span>
                    <span className="text-right">{tx("Volume:")} <strong>{truck.booked_volume_cbm.toFixed(1)}</strong> / {truck.max_volume_cbm} m³</span>
                  </div>

                  <div className="text-[11px] text-indigo-900 font-semibold pt-1 border-t border-indigo-100 flex justify-between">
                    <span>{tx("Remaining Payload Space:")}</span>
                    <span>{truck.max_weight_kg - truck.booked_weight_kg} {tx("kg free")}</span>
                  </div>
                </div>

                {/* Pooled Shipments in this truck */}
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-700">
                    <span>{tx("Consolidated Loads (")}{pooledShipments.length} {tx("Shippers):")}</span>
                    <span className="text-emerald-600 font-bold">
                      {tx("Revenue:")} {pool ? `${inr(pool.revenue ?? pool.total_trip_cost)} of ${inr(pool.total_trip_cost)} trip` : inr(0)}
                    </span>
                  </div>

                  {pooledShipments.length === 0 ? (
                    <p className="text-slate-400 italic text-[11px]">{tx("No shipments pooled yet. Open for bookings along corridor.")}</p>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-36 overflow-y-auto space-y-1">
                      {pooledShipments.map((s) => (
                        <div key={s.id} className="pt-1.5 flex items-center justify-between text-[11px]">
                          <div>
                            <span className="font-semibold text-slate-800">{s.title}</span>
                            <span className="text-slate-400 block">{s.weight_kg} {tx("kg ·")} {s.status === "DELIVERED" ? tx("Delivered ✓") : s.status.replace("_", " ")} {tx("· OTP held by receiver")}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900">{s.allocated_cost ? inr(s.allocated_cost) : "-"}</span>
                            {pool?.status === "IN_TRANSIT" && s.status !== "DELIVERED" && (
                              <Link
                                href={`/tracking/${s.id}`}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1"
                                title={tx("Enter the receiver's OTP and signature/photo")}
                              >
                                <PackageCheck className="w-3 h-3" /> {tt.deliver}
                              </Link>
                            )}
                            <button
                              onClick={() => setRatingShipment(s)}
                              className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition"
                              title={tx("Leave performance review for this shipper")}
                            >
                              <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> {tx("Rate Shipper")}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Milestone Checkpoint Manager (Feature 5) */}
                {pool && pool.waypoints && (
                  <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                    <span className="font-bold text-slate-700 flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5 text-sky-600" /> {tx("Highway Stop Waypoints:")}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {pool.waypoints.map((wp, idx) => (
                        <label
                          key={idx}
                          title={wp.type === "DROP" ? tx("Ticked automatically when the delivery OTP is verified") : tx("Tick when the truck reaches this stop")}
                          className={`flex items-center gap-2 p-2 rounded-lg border text-[11px] ${wp.type === "DROP" ? "cursor-not-allowed" : "cursor-pointer"} transition ${
                            wp.completed ? "bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold" : "bg-slate-50 border-slate-200 text-slate-600"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={wp.completed}
                            disabled={wp.type === "DROP" || pool.status === "COMPLETED"}
                            onChange={(e) => handleToggleWaypoint(pool.id, idx, e.target.checked)}
                            className="rounded text-emerald-600"
                          />
                          <span className="truncate">{wp.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* State Transition Actions */}
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                {pool ? (
                  <div className="flex items-center gap-2">
                    {(pool.status === "OPEN" || pool.status === "OPTIMIZED") && pooledShipments.length > 0 && (
                      <button
                        onClick={() => handleUpdateStatus(pool.id, "LOCKED")}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 rounded-lg transition flex items-center gap-1"
                        title={tx("Stop taking new bookings so you can load the truck")}
                      >
                        <Lock className="w-3.5 h-3.5" /> {tt.lockPool}
                      </button>
                    )}

                    {pool.status === "LOCKED" && (
                      <button
                        onClick={() => handleUpdateStatus(pool.id, "IN_TRANSIT")}
                        className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold px-3 py-1.5 rounded-lg transition"
                      >
                        {tt.startTransit}
                      </button>
                    )}

                    {pool.status === "IN_TRANSIT" && (
                      <button
                        onClick={() => handleUpdateStatus(pool.id, "COMPLETED")}
                        disabled={!allDelivered}
                        title={allDelivered ? tx("Finish the trip") : tx("Each load needs proof of delivery first: click Deliver next to it")}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold px-3 py-1.5 rounded-lg transition"
                      >
                        {allDelivered ? tt.completePool : `Deliveries: ${pooledShipments.filter((s) => s.status === "DELIVERED").length}/${pooledShipments.length} proven`}
                      </button>
                    )}

                    {pool.status === "COMPLETED" && (
                      <span className="text-emerald-700 font-bold flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> {tx("Trip completed")}</span>
                    )}

                    <Link
                      href={`/tracking/${pooledShipments[0]?.id ?? ""}`}
                      className="text-sky-600 hover:underline font-bold flex items-center gap-1 ml-1"
                    >
                      {tx("Open Live Tracking →")}
                    </Link>
                  </div>
                ) : (
                  <span className="text-slate-400 text-xs italic">{tx("No bookings yet. Shippers on this route see this truck and can book space.")}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Truck Modal */}
      {showAddTruckModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">{tx("List New Truck / Route")}</h3>
              <button onClick={() => setShowAddTruckModal(false)} className="text-slate-400 hover:text-slate-700 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTruck} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Truck Model")}</label>
                  <select
                    value={newTruckData.truck_type}
                    onChange={(e) => setNewTruckData({ ...newTruckData, truck_type: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="14ft Eicher Canter">{tx("14ft Eicher Canter (4 Ton)")}</option>
                    <option value="Tata 407 (Medium Duty)">{tx("Tata 407 (2.5 Ton)")}</option>
                    <option value="Tata Ace (Chhota Hathi)">{tx("Tata Ace (1 Ton)")}</option>
                    <option value="19ft Container Truck">{tx("19ft Container (7.5 Ton)")}</option>
                    <option value="32ft Multi-Axle">{tx("32ft Multi-Axle (15 Ton)")}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Vehicle Registration No.")}</label>
                  <input
                    type="text"
                    value={newTruckData.registration_number}
                    onChange={(e) => setNewTruckData({ ...newTruckData, registration_number: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg uppercase font-mono"
                    placeholder={tx("KA-01-AB-1234")}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Max Weight (kg)")}</label>
                  <input
                    type="number"
                    value={newTruckData.max_weight_kg}
                    onChange={(e) => setNewTruckData({ ...newTruckData, max_weight_kg: Number(e.target.value) })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Max Volume (m³)")}</label>
                  <input
                    type="number"
                    step="0.5"
                    value={newTruckData.max_volume_cbm}
                    onChange={(e) => setNewTruckData({ ...newTruckData, max_volume_cbm: Number(e.target.value) })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Origin City")}</label>
                  <input
                    type="text"
                    value={newTruckData.origin_city}
                    onChange={(e) => setNewTruckData({ ...newTruckData, origin_city: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Destination City")}</label>
                  <input
                    type="text"
                    value={newTruckData.destination_city}
                    onChange={(e) => setNewTruckData({ ...newTruckData, destination_city: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Driver Name")}</label>
                  <input
                    type="text"
                    value={newTruckData.driver_name}
                    onChange={(e) => setNewTruckData({ ...newTruckData, driver_name: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Rate per km (₹)")}</label>
                  <input
                    type="number"
                    value={newTruckData.rate_per_km}
                    onChange={(e) => setNewTruckData({ ...newTruckData, rate_per_km: Number(e.target.value) })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Driver Phone")}</label>
                  <input
                    type="tel"
                    value={newTruckData.driver_phone}
                    onChange={(e) => setNewTruckData({ ...newTruckData, driver_phone: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Departure")}</label>
                  <input
                    type="datetime-local"
                    value={newTruckData.available_date}
                    onChange={(e) => setNewTruckData({ ...newTruckData, available_date: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="pt-2">
                <label className="inline-flex items-center cursor-pointer font-bold text-amber-800">
                  <input
                    type="checkbox"
                    checked={newTruckData.is_return_trip}
                    onChange={(e) => setNewTruckData({ ...newTruckData, is_return_trip: e.target.checked })}
                    className="rounded text-amber-600 mr-2"
                  />
                  {tx("Mark as Empty Return-Trip (Prioritize for back-haul discount)")}
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowAddTruckModal(false)}
                  className="px-3 py-2 rounded-lg border text-slate-600"
                >
                  {tx("Cancel")}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold flex items-center gap-1.5"
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />} {tx("Register Truck & Route")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rate Shipper Modal (Task 7) */}
      {ratingShipment && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
                <h3 className="font-bold text-slate-900">{tx("Rate & Review Shipper")}</h3>
              </div>
              <button
                onClick={() => setRatingShipment(null)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                &times;
              </button>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1">
              <p className="font-bold text-slate-800">{ratingShipment.title}</p>
              <p className="text-slate-500">{tx("Shipper ID: #")}{ratingShipment.shipper_id} &bull; {ratingShipment.weight_kg} {tx("kg payload")}</p>
            </div>

            <form onSubmit={handleSubmitShipperRating} className="space-y-4 text-xs">
              {ratingError && <div className="p-2 rounded-lg bg-red-50 text-red-700 border border-red-200">{ratingError}</div>}
              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  {tx("Overall Shipper Rating:")}
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setStarCount(star)}
                      className="p-1 text-amber-400 hover:scale-110 transition"
                    >
                      <Star className={`w-6 h-6 ${star <= starCount ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
                    </button>
                  ))}
                  <span className="font-bold text-slate-700 ml-2">{starCount} {tx("/ 5 Stars")}</span>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  {tx("Feedback on Cargo Packaging & Loading Coordination:")}
                </label>
                <textarea
                  rows={3}
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder={tx("e.g. Excellent pallet packaging, exact weight declared, punctual warehouse handover.")}
                  className="w-full border rounded-lg p-2.5 text-xs text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setRatingShipment(null)}
                  className="px-3 py-1.5 rounded-lg border text-slate-600"
                >
                  {tx("Cancel")}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                >
                  {tx("Submit Shipper Review")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
