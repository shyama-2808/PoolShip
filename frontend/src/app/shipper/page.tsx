"use client";

import { useT } from "@/lib/useStore";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Package,
  CheckCircle2,
  Leaf,
  AlertTriangle,
  Truck,
  ShieldCheck,
  ShieldAlert,
  Download,
  Star,
  Plus,
  Eye,
  MapPin,
  Loader2,
  Camera,
} from "lucide-react";
import { store, Shipment, Pool, User, BookingOption } from "@/lib/store";
import { geocode, lookupPlace } from "@/lib/geo";
import { translations, Locale } from "@/locales/translations";
import PageGuide from "@/components/layout/PageGuide";

import { useTx } from "@/lib/i18n";
const inr = (x: number) => `₹${Math.round(x).toLocaleString("en-IN")}`;
const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function ShipperDashboard() {
  const tx = useTx();
  const tt = useT();
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [pools, setPools] = useState<Pool[]>([]);
  const [lang, setLang] = useState<Locale>("en");

  // Booking Modal
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [options, setOptions] = useState<BookingOption[] | null>(null);
  const [bookingBusy, setBookingBusy] = useState<number | null>(null);
  const [bookingError, setBookingError] = useState("");
  const [showPaymentSuccess, setShowPaymentSuccess] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Review Modal
  const [ratingShipment, setRatingShipment] = useState<Shipment | null>(null);
  const [starCount, setStarCount] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewError, setReviewError] = useState("");

  // Dispute Modal
  const [disputeShipment, setDisputeShipment] = useState<Shipment | null>(null);
  const [disputeType, setDisputeType] = useState("Damaged Goods");
  const [disputeAmount, setDisputeAmount] = useState(5000);
  const [disputeDesc, setDisputeDesc] = useState("");
  const [disputePhoto, setDisputePhoto] = useState<string | null>(null);
  const [disputeSubmitted, setDisputeSubmitted] = useState(false);
  const [disputeError, setDisputeError] = useState("");

  // Form State
  const now = new Date();
  const [formData, setFormData] = useState({
    title: "Precision Automotive Gear Blanks",
    goods_type: "Hardware",
    weight_kg: 850,
    volume_cbm: 2.5,
    length_cm: 150,
    width_cm: 100,
    height_cm: 100,
    origin_address: "Peenya Industrial Area, Bangalore",
    origin_lat: 13.0285,
    origin_lng: 77.5197,
    destination_address: "Ambattur Industrial Estate, Chennai",
    dest_lat: 13.1143,
    dest_lng: 80.1548,
    is_perishable: false,
    is_hazardous: false,
    is_fragile: true,
    has_insurance: true,
    declared_value: 280000,
    window_start: toLocalInput(new Date(now.getTime() + 2 * 86400000)),
    window_end: toLocalInput(new Date(now.getTime() + 5 * 86400000)),
  });
  const [posting, setPosting] = useState(false);

  const [filterStatus, setFilterStatus] = useState<string>("ALL");

  useEffect(() => {
    const update = () => {
      setCurrentUser(store.getCurrentUser());
      setShipments(store.getShipments());
      setPools(store.getPools());
      setLang(store.getLanguage());
    };
    update();
    const unsub = store.subscribe(update);
    return () => unsub();
  }, []);

  const t = translations[lang] || translations.en;

  const flash = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 5000);
  };

  // Filter shipments for current shipper (the backend already sends only yours)
  const myShipments = shipments
    .filter((s) => currentUser?.role === "ADMIN" || s.shipper_id === currentUser?.id)
    .filter((s) => filterStatus === "ALL" || s.status === filterStatus);

  // Your part of the CO2 each pool saved, in proportion to your weight on the truck
  const myCo2 = shipments
    .filter((s) => s.pool_id && s.shipper_id === currentUser?.id)
    .reduce((sum, s) => {
      const p = pools.find((x) => x.id === s.pool_id);
      return p && p.current_weight_kg ? sum + (p.co2_saved_kg * s.weight_kg) / p.current_weight_kg : sum;
    }, 0);

  // Typing an address moves its map point (built-in list of places, then OpenStreetMap)
  const resolveAddress = async (which: "origin" | "dest") => {
    const address = which === "origin" ? formData.origin_address : formData.destination_address;
    const hit = await geocode(address);
    if (!hit) {
      flash(false, tx("Couldn't find \"{place}\" on the map. Add the city name, e.g. \"Peenya, Bangalore\".", { place: address }));
      return null;
    }
    setFormData((f) => (which === "origin" ? { ...f, origin_lat: hit.lat, origin_lng: hit.lng } : { ...f, dest_lat: hit.lat, dest_lng: hit.lng }));
    return hit;
  };

  const handlePostShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setPosting(true);
    const o = await resolveAddress("origin");
    const d = await resolveAddress("dest");
    if (!o || !d) {
      setPosting(false);
      return;
    }
    const res = await store.createShipment({
      title: formData.title,
      goods_type: formData.goods_type,
      weight_kg: Number(formData.weight_kg),
      volume_cbm: Number(formData.volume_cbm),
      length_cm: Number(formData.length_cm),
      width_cm: Number(formData.width_cm),
      height_cm: Number(formData.height_cm),
      origin_address: formData.origin_address,
      origin_lat: o.lat,
      origin_lng: o.lng,
      destination_address: formData.destination_address,
      dest_lat: d.lat,
      dest_lng: d.lng,
      is_perishable: formData.is_perishable,
      is_hazardous: formData.is_hazardous,
      is_fragile: formData.is_fragile,
      has_insurance: formData.has_insurance,
      declared_value: Number(formData.declared_value),
      delivery_window_start: new Date(formData.window_start).toISOString(),
      delivery_window_end: new Date(formData.window_end).toISOString(),
    });
    setPosting(false);
    if (!res.ok) return flash(false, res.message);
    const n = res.data?.options ?? 0;
    flash(true, n ? tx("Shipment posted. {n} truck(s) on this route can take it: click \"Select & Book Truck Pool\".", { n })
      : "Shipment posted. No truck on this route has room yet; it stays open for new trucks.");
  };

  const handleOpenBooking = async (shipment: Shipment) => {
    if (!currentUser?.is_verified) {
      flash(false, tx("Booking blocked: your GSTIN / KYC is not verified yet. Upload your GST certificate on your Profile page."));
      return;
    }
    setSelectedShipment(shipment);
    setOptions(null);
    setBookingError("");
    setShowBookingModal(true);
    const res = await store.getBookingOptions(shipment.id);
    if (!res.ok) setBookingError(res.message);
    setOptions(res.data || []);
  };

  const handleConfirmBooking = async (truckId: number) => {
    if (!selectedShipment) return;
    setBookingBusy(truckId);
    const res = await store.bookPoolShare(selectedShipment.id, truckId);
    setBookingBusy(null);
    if (!res.ok) {
      setBookingError(res.message);
      return;
    }
    setShowBookingModal(false);
    setShowPaymentSuccess(true);
    setTimeout(() => setShowPaymentSuccess(false), 4000);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingShipment || !currentUser) return;
    const res = await store.addRating({
      shipment_id: ratingShipment.id,
      rating: starCount,
      comment: reviewComment || "On-time delivery and good consignment handling.",
    });
    if (!res.ok) {
      setReviewError(res.message);
      return;
    }
    setReviewSubmitted(true);
    setTimeout(() => {
      setReviewSubmitted(false);
      setRatingShipment(null);
      setReviewComment("");
    }, 2000);
  };

  const handleDisputePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_000_000) {
      setDisputeError("Photo too large (max 2 MB)");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setDisputePhoto(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeShipment || !currentUser) return;
    const res = await store.createDispute({
      shipment_id: disputeShipment.id,
      claim_type: disputeType,
      claimed_amount: Number(disputeAmount),
      description: disputeDesc || "Cargo packaging damaged during transit. Claiming partial loss.",
      photo_url: disputePhoto || undefined,
    });
    if (!res.ok) {
      setDisputeError(res.message);
      return;
    }
    setDisputeSubmitted(true);
    setTimeout(() => {
      setDisputeSubmitted(false);
      setDisputeShipment(null);
      setDisputePhoto(null);
      setDisputeDesc("");
    }, 2500);
  };

  const originHint = lookupPlace(formData.origin_address);
  const destHint = lookupPlace(formData.destination_address);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Header & Verification Banner */}
      <div className="space-y-4">
        <div className="page-header accent-sky flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="icon-tile bg-gradient-to-br from-sky-500 to-blue-600 text-white p-2 rounded-xl">
                <Package className="w-5 h-5" />
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900">{t.shipperPortal}</h1>
              {currentUser?.is_verified ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> {t.verifiedBadge}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600" /> {tx("Verification Pending")}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-1">
              {tx("Active Business:")} <span className="font-semibold text-slate-800">{currentUser?.company_name || currentUser?.full_name}</span> ({currentUser?.email})
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2 rounded-xl flex items-center gap-2 font-medium">
              <Leaf className="w-4 h-4 text-emerald-600" />
              <span>{tx("Your CO₂ saved by pooling:")} <strong>{myCo2.toFixed(1)} {tx("kg")}</strong></span>
            </div>
          </div>
        </div>

        <PageGuide id="shipper" accent="sky" steps={[
          { title: "Post your load", text: "Fill the form on the left and press the blue button." },
          { title: "Find a truck", text: "On your load, press Find Trucks, pick one and confirm." },
          { title: "Track & invoice", text: "Follow it live, then download the GST invoice." },
        ]} />

        {/* Unverified User Blocker Banner */}
        {!currentUser?.is_verified && (
          <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-r-xl flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-800 space-y-1">
              <p className="font-bold text-sm">{tx("Action Required: Business Account Unverified")}</p>
              <p>{t.unverifiedNotice}</p>
              <p className="text-[11px] text-amber-700">
                {currentUser?.kyc_status === "PENDING"
                  ? tx("Your GST document is with the admin for review.")
                  : currentUser?.kyc_status === "REJECTED"
                    ? tx("Your document was rejected{note}. Upload a clearer copy.", { note: currentUser?.kyc_note ? `: ${currentUser.kyc_note}` : "" })
                    : tx("Upload your GST certificate to get verified.")}{" "}
                <Link href="/profile" className="font-bold underline">{tx("Go to Profile →")}</Link>
              </p>
            </div>
          </div>
        )}

        {toast && (
          <div className={`p-3 rounded-xl text-sm border ${toast.ok ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-800"}`}>
            {toast.text}
          </div>
        )}

        {showPaymentSuccess && (
          <div className="bg-emerald-600 text-white p-4 rounded-xl shadow-lg flex items-center gap-3 text-sm animate-bounce">
            <CheckCircle2 className="w-5 h-5 text-emerald-200 shrink-0" />
            <div>
              <p className="font-bold">{tx("Booking Confirmed & Paid!")}</p>
              <p className="text-xs text-emerald-100">{tx("Consignment locked into truck pool. Free capacity updated on transporter dashboard.")}</p>
            </div>
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-12 gap-8">
        {/* Post Shipment Form (Feature 2) */}
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Package className="w-5 h-5 text-sky-600" />
            <h2 className="text-base font-bold text-slate-900">{t.postShipment}</h2>
          </div>

          <form onSubmit={handlePostShipment} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 uppercase mb-1">{t.cargoTitle}</label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{t.goodsCategory}</label>
                <select
                  value={formData.goods_type}
                  onChange={(e) => setFormData({ ...formData, goods_type: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="Hardware">{tx("Hardware / Machined")}</option>
                  <option value="Textiles">{tx("Textiles & Fabrics")}</option>
                  <option value="FMCG">{tx("FMCG / Dry Goods")}</option>
                  <option value="Electronics">{tx("Electronics & PCBs")}</option>
                  <option value="Perishable">{tx("Perishable (Agri/Cold)")}</option>
                  <option value="Chemicals">{tx("Industrial Chemicals")}</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{t.weight}</label>
                <input
                  type="number"
                  value={formData.weight_kg}
                  onChange={(e) => setFormData({ ...formData, weight_kg: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{t.volume}</label>
                <input
                  type="number"
                  step="0.1"
                  value={formData.volume_cbm}
                  onChange={(e) => setFormData({ ...formData, volume_cbm: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{tx("Declared Value (₹)")}</label>
                <input
                  type="number"
                  value={formData.declared_value}
                  onChange={(e) => setFormData({ ...formData, declared_value: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{t.pickupLocation}</label>
                <input
                  type="text"
                  value={formData.origin_address}
                  onChange={(e) => setFormData({ ...formData, origin_address: e.target.value })}
                  onBlur={() => resolveAddress("origin")}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  required
                />
                <span className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3" /> {formData.origin_lat.toFixed(4)}, {formData.origin_lng.toFixed(4)}
                  {originHint ? ` (matched "${originHint.label}")` : tx(" (looked up on OpenStreetMap when you post)")}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{t.dropLocation}</label>
                <input
                  type="text"
                  value={formData.destination_address}
                  onChange={(e) => setFormData({ ...formData, destination_address: e.target.value })}
                  onBlur={() => resolveAddress("dest")}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  required
                />
                <span className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3" /> {formData.dest_lat.toFixed(4)}, {formData.dest_lng.toFixed(4)}
                  {destHint ? ` (matched "${destHint.label}")` : tx(" (looked up on OpenStreetMap when you post)")}
                </span>
              </div>
            </div>

            {/* Delivery window (Feature 2) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{tx("Deliver from")}</label>
                <input
                  type="datetime-local"
                  value={formData.window_start}
                  onChange={(e) => setFormData({ ...formData, window_start: e.target.value })}
                  className="w-full px-2 py-2 border border-slate-300 rounded-lg text-xs"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 uppercase mb-1">{tx("Deliver by")}</label>
                <input
                  type="datetime-local"
                  value={formData.window_end}
                  min={formData.window_start}
                  onChange={(e) => setFormData({ ...formData, window_end: e.target.value })}
                  className="w-full px-2 py-2 border border-slate-300 rounded-lg text-xs"
                  required
                />
              </div>
            </div>

            {/* Special Cargo & Feature 11 Insurance */}
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.is_fragile}
                    onChange={(e) => setFormData({ ...formData, is_fragile: e.target.checked })}
                    className="rounded text-sky-600 mr-1.5"
                  />
                  {tx("Fragile")}
                </label>
                <label className="inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.is_perishable}
                    onChange={(e) => setFormData({ ...formData, is_perishable: e.target.checked })}
                    className="rounded text-sky-600 mr-1.5"
                  />
                  {tx("Perishable")}
                </label>
                <label className="inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.is_hazardous}
                    onChange={(e) => setFormData({ ...formData, is_hazardous: e.target.checked })}
                    className="rounded text-sky-600 mr-1.5"
                  />
                  {tx("Hazardous")}
                </label>
              </div>

              <div className="pt-1 border-t border-slate-200 flex items-center justify-between">
                <label className="inline-flex items-center cursor-pointer font-bold text-sky-900">
                  <input
                    type="checkbox"
                    checked={formData.has_insurance}
                    onChange={(e) => setFormData({ ...formData, has_insurance: e.target.checked })}
                    className="rounded text-sky-600 mr-1.5"
                  />
                  {tx("Transit Insurance (+0.75%)")}
                </label>
                <span className="text-[11px] font-semibold text-sky-700">
                  {formData.has_insurance ? `+ ₹${Math.round(formData.declared_value * 0.0075)}` : tx("None")}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={posting}
              className="w-full bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold py-2.5 rounded-xl shadow transition text-sm flex items-center justify-center gap-2"
            >
              {posting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} {t.postAndFind}
            </button>
          </form>
        </div>

        {/* My Shipments List (Feature 2 & 3) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">{t.myShipments}</h2>
              <p className="text-xs text-slate-500">{tx("Track consignment status and book available truck capacity")}</p>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
              {["ALL", "POSTED", "MATCHED", "POOLED", "IN_TRANSIT", "DELIVERED"].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition ${
                    filterStatus === st ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tx(st.replace(/_/g, " "))}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {myShipments.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-slate-500 text-sm">
                {tx("No shipments found matching the selected filter.")}
              </div>
            ) : (
              myShipments.map((s) => (
                <div key={s.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-900 text-sm">{s.title}</h3>
                        <span className="text-[10px] bg-slate-100 text-slate-600 font-mono px-1.5 py-0.5 rounded">
                          #{s.id}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {tx("Category:")} {s.goods_type} {tx("· Delivery OTP (give to the receiver):")} <span className="font-mono font-bold text-slate-800">{s.delivery_otp}</span>
                      </p>
                    </div>

                    {/* Status Badge */}
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                      s.status === "DELIVERED" ? "bg-emerald-100 text-emerald-800" :
                      s.status === "IN_TRANSIT" ? "bg-amber-100 text-amber-800" :
                      s.status === "POOLED" ? "bg-sky-100 text-sky-800" : "bg-purple-100 text-purple-800"
                    }`}>
                      {tx(s.status.replace(/_/g, " "))}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 block">{tx("Route")}</span>
                      <span className="font-semibold text-slate-800 truncate block">{s.origin_address.split(",")[0]} → {s.destination_address.split(",")[0]}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{tx("Cargo Payload")}</span>
                      <span className="font-semibold text-slate-800">{s.weight_kg} {tx("kg ·")} {s.volume_cbm} m³</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{tx("Allocated Cost")}</span>
                      <span className="font-bold text-slate-900">
                        {s.allocated_cost ? inr(s.allocated_cost) : tx("Pending Match")}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">{tx("Transit Insurance")}</span>
                      <span className={`font-semibold ${s.has_insurance ? "text-emerald-600" : "text-slate-500"}`}>
                        {s.has_insurance ? tx("Active (+0.75%)") : tx("None")}
                      </span>
                    </div>
                  </div>

                  {/* Actions depending on status */}
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 text-xs">
                    <div className="flex items-center gap-2">
                      {(s.status === "MATCHED" || s.status === "POSTED") && (
                        <button
                          onClick={() => handleOpenBooking(s)}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 rounded-lg shadow-sm transition flex items-center gap-1.5"
                        >
                          <Truck className="w-3.5 h-3.5" /> {s.status === "MATCHED" ? tx("Select & Book Truck Pool") : tx("Find Trucks")}
                        </button>
                      )}

                      {s.status === "POOLED" && (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> {tx("Space Reserved in Pool #")}{s.pool_id}
                        </span>
                      )}

                      {(s.status === "IN_TRANSIT" || s.status === "POOLED" || s.status === "DELIVERED") && (
                        <Link
                          href={`/tracking/${s.id}`}
                          className="text-sky-600 hover:underline font-bold flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> {tx("View Live Tracking →")}
                        </Link>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {s.status === "DELIVERED" && (
                        <>
                          <Link
                            href={`/invoice/${s.id}`}
                            target="_blank"
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition"
                            title={tx("Open the GST invoice & e-way bill, then save it as PDF")}
                          >
                            <Download className="w-3.5 h-3.5 text-slate-600" /> {tt.invoice}
                          </Link>

                          <button
                            onClick={() => setRatingShipment(s)}
                            className="bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition border border-amber-200"
                          >
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" /> {tx("Review")}
                          </button>
                        </>
                      )}

                      {/* Dispute Trigger */}
                      <button
                        onClick={() => setDisputeShipment(s)}
                        className="text-slate-400 hover:text-red-600 text-[11px] font-medium transition"
                      >
                        {tx("Raise Dispute")}
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Booking Modal (Feature 3 & 4: Space Booking & Mock Payment) */}
      {showBookingModal && selectedShipment && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-bold text-indigo-600 uppercase">{tx("Available Highway Corridors")}</span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">{tx("Book Truck Share for #")}{selectedShipment.id}</h3>
              </div>
              <button
                onClick={() => setShowBookingModal(false)}
                className="text-slate-400 hover:text-slate-700 font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
              <p><strong>{tx("Your Consignment:")}</strong> {selectedShipment.title} ({selectedShipment.weight_kg} {tx("kg,")} {selectedShipment.volume_cbm} m³)</p>
              <p><strong>{tx("Corridor:")}</strong> {selectedShipment.origin_address} → {selectedShipment.destination_address}</p>
            </div>

            {bookingError && (
              <div className="p-3 rounded-xl text-xs bg-red-50 border border-red-200 text-red-800">{bookingError}</div>
            )}

            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-700 uppercase">{tx("Trucks going your way (cheapest share first)")}</h4>
              {options === null && (
                <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {tx("Matching your route against every truck...")}</p>
              )}
              {options !== null && options.length === 0 && (
                <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4">
                  {tx("No truck can take this shipment right now (wrong route, full, already locked, or goods that can't share a truck). It stays open, and you'll get a notification when a truck on this route is listed.")}
                </p>
              )}
              {options?.map((o) => {
                const premium = selectedShipment.has_insurance ? (selectedShipment.declared_value || 0) * 0.0075 : 0;
                const gst = o.your_share * 0.12;
                return (
                  <div key={o.truck_id} className="p-4 rounded-xl border border-slate-200 hover:border-indigo-500 transition space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-indigo-700">{o.pool_code}</span>
                        {o.is_return_trip && <span className="ml-2 text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.5 rounded">{tx("Return run")}</span>}
                        <h5 className="font-bold text-slate-900 text-sm">{o.corridor_name} · {o.trip_km} {tx("km")}</h5>
                        <p className="text-[11px] text-slate-500">
                          {tx("Vehicle:")} {o.truck_type} ({o.registration_number}{tx(") · Driver:")} {o.driver_name || "TBA"}
                          {o.departure ? ` · Leaves ${new Date(o.departure).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs text-slate-400 block">{tx("You pay for your space")}</span>
                        <span className="text-base font-extrabold text-emerald-600">{inr(o.your_share)}</span>
                        <span className="text-[10px] text-emerald-700 block font-medium">
                          {o.saving > 0 ? tx("Save {save} vs a truck alone ({solo})", { save: inr(o.saving), solo: inr(o.solo_cost) }) : tx("Truck alone: {solo}", { solo: inr(o.solo_cost) })}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600 bg-slate-50 rounded-lg p-2">
                      <span>{tx("You use")} <strong>{Math.round((100 * o.your_share) / o.trip_cost)}%</strong> {tx("of the truck's trip (")}{inr(o.trip_cost)}); {o.shippers_after} {tx("shipper(s) on board")}</span>
                      <span>{tx("Fill now")} <strong>{o.fill_now_pct}%</strong> {tx("→ after you")} <strong>{o.fill_after_pct}%</strong></span>
                      <span title={Object.values(o.market_factors).join("\n")}>
                        {tx("Today's market rate for this space:")} <strong>{inr(o.market_price)}</strong> (×{o.market_multiplier})
                      </span>
                    </div>

                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${Math.min(100, o.fill_after_pct)}%` }} />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="text-[11px] text-slate-600 space-y-0.5">
                        <p>{tx("Freight")} {inr(o.your_share)} {tx("+ GST 12%")} {inr(gst)}{premium ? ` + insurance ${inr(premium)}` : ""} = <strong className="text-slate-900">{inr(o.your_share + gst + premium)}</strong></p>
                        <p className="text-emerald-700 font-semibold flex items-center gap-1"><Leaf className="w-3.5 h-3.5 text-emerald-600" /> {tx("Pool saves")} {o.co2_saved_kg} {tx("kg CO₂")}</p>
                      </div>
                      <button
                        disabled={bookingBusy !== null}
                        onClick={() => handleConfirmBooking(o.truck_id)}
                        className="text-xs font-bold px-4 py-2 rounded-xl transition bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white shadow flex items-center gap-1.5"
                      >
                        {bookingBusy === o.truck_id && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {tx("Confirm & Pay Share (Mock)")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Rating & Review Modal (Feature 7) */}
      {ratingShipment && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">{tx("Rate Delivery Experience")}</h3>
            <p className="text-xs text-slate-500">{tx("Shipment #")}{ratingShipment.id}: {ratingShipment.title}</p>

            {reviewSubmitted ? (
              <div className="bg-emerald-50 text-emerald-800 p-4 rounded-xl text-center text-xs font-bold">
                {tx("Thank you! Rating saved to transporter profile.")}
              </div>
            ) : (
              <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs">
                {reviewError && <div className="p-2 rounded-lg bg-red-50 text-red-700 border border-red-200">{reviewError}</div>}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Star Rating")}</label>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((st) => (
                      <button
                        type="button"
                        key={st}
                        onClick={() => setStarCount(st)}
                        className="p-1 hover:scale-110 transition"
                      >
                        <Star className={`w-6 h-6 ${st <= starCount ? "text-amber-400 fill-amber-400" : "text-slate-300"}`} />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Feedback Comment")}</label>
                  <textarea
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={tx("Punctual driver, smooth handover...")}
                    className="w-full p-2.5 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => { setRatingShipment(null); setReviewError(""); }}
                    className="px-3 py-1.5 rounded-lg border text-slate-600"
                  >
                    {tx("Cancel")}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                  >
                    {tx("Submit Rating")}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Dispute Modal (Feature 12) */}
      {disputeShipment && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">{tx("Raise Claim / Dispute")}</h3>
            <p className="text-xs text-slate-500">{tx("Consignment #")}{disputeShipment.id}: {disputeShipment.title}</p>

            {disputeSubmitted ? (
              <div className="bg-emerald-50 text-emerald-800 p-4 rounded-xl text-center text-xs font-bold">
                {tx("Claim registered! Admin operations desk has been notified.")}
              </div>
            ) : (
              <form onSubmit={handleDisputeSubmit} className="space-y-3 text-xs">
                {disputeError && <div className="p-2 rounded-lg bg-red-50 text-red-700 border border-red-200">{disputeError}</div>}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Dispute Type")}</label>
                  <select
                    value={disputeType}
                    onChange={(e) => setDisputeType(e.target.value)}
                    className="w-full p-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Damaged Goods">{tx("Damaged Goods in Transit")}</option>
                    <option value="Severe Delivery Delay">{tx("Severe Delivery Delay (Penalty)")}</option>
                    <option value="Missing Package Count">{tx("Missing Package Count")}</option>
                    <option value="Vehicle Breakdown">{tx("Vehicle Breakdown")}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Claim Amount (₹)")}</label>
                  <input
                    type="number"
                    value={disputeAmount}
                    onChange={(e) => setDisputeAmount(Number(e.target.value))}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Description & Evidence")}</label>
                  <textarea
                    rows={3}
                    value={disputeDesc}
                    onChange={(e) => setDisputeDesc(e.target.value)}
                    placeholder={tx("Provide details of the damaged goods or late delay...")}
                    className="w-full p-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{tx("Evidence photo (optional)")}</label>
                  {disputePhoto ? (
                    <div className="flex items-center gap-2">
                      <img src={disputePhoto} alt={tx("Evidence")} className="h-16 w-24 object-cover rounded border" />
                      <button type="button" onClick={() => setDisputePhoto(null)} className="text-red-600 text-[11px]">{tx("Remove")}</button>
                    </div>
                  ) : (
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 border border-dashed border-slate-300 rounded-lg hover:border-red-400">
                      <Camera className="w-4 h-4 text-slate-500" /> {tx("Upload photo")}
                      <input type="file" accept="image/*" onChange={handleDisputePhoto} className="hidden" />
                    </label>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => { setDisputeShipment(null); setDisputeError(""); }}
                    className="px-3 py-1.5 rounded-lg border text-slate-600"
                  >
                    {tx("Cancel")}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold"
                  >
                    {tx("Submit Dispute to Admin")}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
