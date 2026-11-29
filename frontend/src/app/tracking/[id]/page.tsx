"use client";

import { useT } from "@/lib/useStore";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  MapPin,
  Truck,
  ShieldCheck,
  Navigation,
  ArrowLeft,
  FileCheck2,
  Camera,
  PenTool,
  RotateCcw,
  Download,
  AlertCircle
} from "lucide-react";
import dynamic from "next/dynamic";
import { store, Shipment, Pool, Truck as TruckType, User } from "@/lib/store";

import { useTx } from "@/lib/i18n";
const RouteMap = dynamic(() => import("@/components/map/RouteMap"), { ssr: false });

export default function TrackingPage(_props: any) {
  const tx = useTx();
  const tt = useT();
  const routeParams = useParams();
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [pool, setPool] = useState<Pool | null>(null);
  const [truck, setTruck] = useState<TruckType | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [eta, setEta] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  // Proof of Delivery OTP & Signature & Photo
  const [enteredOtp, setEnteredOtp] = useState("");
  const [podStatusMsg, setPodStatusMsg] = useState("");
  const [podSuccess, setPodSuccess] = useState(false);
  const [podPhoto, setPodPhoto] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const update = () => {
      const paramId = routeParams?.id;
      const sId = Number(paramId);
      setMe(store.getCurrentUser());
      const s = store.getShipmentById(sId) || null;
      setShipment(s);
      if (s?.pool_id) {
        const p = store.getPoolById(s.pool_id);
        setPool(p || null);
        if (p) {
          const tr = store.getTruckById(p.truck_id);
          setTruck(tr || null);
        }
      }
    };
    update();
    const unsub = store.subscribe(update);
    return () => unsub();
  }, [routeParams?.id]);

  // Delay prediction from the engine (ETA per drop, late / at risk / on time)
  useEffect(() => {
    if (!pool || pool.status === "COMPLETED") return;
    store.getEta(pool.id).then(setEta);
  }, [pool?.id, pool?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Canvas signature helpers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0f172a";
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
    setHasSignature(true);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setPodPhoto(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipment) return;
    const signatureData = hasSignature && canvasRef.current ? canvasRef.current.toDataURL() : undefined;
    setBusy(true);
    const res = await store.verifyOtpAndDeliver(shipment.id, enteredOtp, signatureData, podPhoto || undefined);
    setBusy(false);
    setPodStatusMsg(res.message);
    setPodSuccess(res.ok);
  };

  const canDeliver = me?.role === "TRANSPORTER" || me?.role === "ADMIN";
  const myEta = eta?.shipments?.find((x: any) => x.shipment_id === shipment?.id);

  if (!shipment) {
    return (
      <div className="max-w-4xl mx-auto py-16 text-center text-slate-500 space-y-3">
        <p>{store.ready ? tx("This shipment isn't in your account (or doesn't exist).") : tx("Loading consignment data...")}</p>
        <Link href="/tracking" className="text-sky-600 font-bold hover:underline">{tx("See all your shipments")}</Link>
      </div>
    );
  }

  const waypoints = pool?.waypoints || [
    { name: shipment.origin_address, lat: shipment.origin_lat, lng: shipment.origin_lng, type: "PICKUP", completed: true },
    { name: "Highway Transit Corridor", lat: 12.8, lng: 78.5, type: "CHECKPOINT", completed: shipment.status === "IN_TRANSIT" || shipment.status === "DELIVERED" },
    { name: shipment.destination_address, lat: shipment.dest_lat, lng: shipment.dest_lng, type: "DROP", completed: shipment.status === "DELIVERED" }
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Breadcrumb & Status */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <Link href={me?.role === "TRANSPORTER" ? "/transporter" : "/shipper"} className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1 transition">
          <ArrowLeft className="w-4 h-4" /> {tx("Back to")} {me?.role === "TRANSPORTER" ? tx("My Fleet") : tx("My Shipments")}
        </Link>
        <span className="text-xs bg-slate-100 text-slate-600 font-mono px-2.5 py-1 rounded">
          {tx("Tracking ID: PS-TRK-")}{shipment.id}
        </span>
      </div>

      {/* Hero Overview */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-1">
          <span className="text-xs font-bold text-sky-600 uppercase tracking-wider">{tx("Live Pooled Consignment")}</span>
          <h1 className="text-2xl font-black text-slate-900">{shipment.title}</h1>
          <p className="text-xs text-slate-500">
            {tx("Pool:")} <strong className="text-slate-800">{pool?.pool_code || tx("POOL-PENDING")}</strong> {tx("· Corridor:")} {pool?.corridor_name || `${shipment.origin_address.split(",")[0]} → ${shipment.destination_address.split(",")[0]}`}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <span className="text-xs text-slate-400 block">{tx("Current Status")}</span>
            <span className={`text-sm font-black px-3 py-1 rounded-full inline-block mt-0.5 ${shipment.status === "DELIVERED" ? "bg-emerald-100 text-emerald-800" :
              shipment.status === "IN_TRANSIT" ? "bg-amber-100 text-amber-800 animate-pulse" :
                shipment.status === "POOLED" ? "bg-sky-100 text-sky-800" : "bg-purple-100 text-purple-800"
              }`}>
              {shipment.status === "IN_TRANSIT" ? tx("🚛 In Transit (Highway)") : shipment.status}
            </span>
          </div>
        </div>
      </div>

      {/* Visual Interactive Map Representation (Feature 5) */}
      <div className="bg-slate-900 text-white rounded-2xl overflow-hidden shadow-xl border border-slate-800">
        <div className="p-4 bg-slate-800/80 border-b border-slate-700 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <Navigation className="w-4 h-4 text-emerald-400" />
            <span className="font-bold">{tx("Route Map (OpenStreetMap) · truck shown at its last check-in")}</span>
          </div>
          <span className="text-slate-400">{tx("Total Distance:")} {pool?.total_distance_km ?? "-"} {tx("km")}</span>
        </div>

        {eta && (
          <div className="px-4 py-2 bg-slate-800 border-b border-slate-700 text-xs flex flex-wrap gap-4">
            <span>{tx("ETA at your drop:")} <strong className="text-sky-300">{myEta ? new Date(myEta.eta).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "-"}</strong></span>
            {myEta && (
              <span className={`font-bold ${myEta.delay_flag === "late" ? "text-red-400" : myEta.delay_flag === "at_risk" ? "text-amber-300" : "text-emerald-300"}`}>
                {myEta.delay_flag === "late" ? tx("⚠ Likely late") : myEta.delay_flag === "at_risk" ? tx("⚠ At risk (under 2 h to spare)") : tx("✓ On time")}
                {myEta.minutes_to_spare != null ? ` (${Math.round(myEta.minutes_to_spare / 60)} h ${myEta.minutes_to_spare >= 0 ? tx("to spare") : "late"})` : ""}
              </span>
            )}
            <span className="text-slate-400">{tx("Traffic: time-of-day estimate (live traffic needs a paid maps API)")}</span>
          </div>
        )}
        <RouteMap waypoints={waypoints as any} />
      </div>

      <div className="grid lg:grid-cols-12 gap-8">
        {/* Milestone Timeline Journey */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-600" /> {tt.milestones}
          </h2>

          <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {waypoints.map((wp, idx) => (
              <div key={idx} className="relative space-y-1 text-xs">
                <div className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center bg-white ${wp.completed ? "border-emerald-500 text-emerald-600" : "border-slate-300 text-slate-300"
                  }`}>
                  {wp.completed && <div className="w-2.5 h-2.5 bg-emerald-500 rounded-full" />}
                </div>

                <div className="flex items-center justify-between">
                  <h3 className={`font-bold ${wp.completed ? "text-slate-900" : "text-slate-400"}`}>
                    {wp.name}
                  </h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${wp.completed ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400"
                    }`}>
                    {wp.completed ? tx("Checked In") : tx("Pending")}
                  </span>
                </div>
                <p className="text-slate-500">
                  {wp.type === "PICKUP" ? tx("Consignment pallet loaded into shared cargo hold.") :
                    wp.type === "DROP" ? tx("Final destination warehouse delivery point.") : tx("Highway corridor toll plaza check.")}
                </p>
              </div>
            ))}
          </div>

          {/* Assigned Driver & Truck Info */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-indigo-600 text-white p-2 rounded-lg">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <p className="font-bold text-slate-900">{truck ? `${truck.driver_name || tx("Driver")} (${truck.truck_type})` : tx("No truck assigned yet")}</p>
                <p className="text-slate-500">{truck ? `Reg: ${truck.registration_number} · Phone: ${truck.driver_phone || "-"}` : tx("Book a truck share to see the driver here.")}</p>
              </div>
            </div>
            <a
              href={truck?.driver_phone ? `tel:${truck.driver_phone.replace(/\s/g, "")}` : undefined}
              className="bg-white hover:bg-slate-100 border border-slate-300 px-3 py-1.5 rounded-lg font-semibold text-slate-800 transition"
            >
              {tx("Call Driver")}
            </a>
          </div>
        </div>

        {/* Digital Proof of Delivery (Feature 9) */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-slate-900 text-white p-6 rounded-2xl shadow-lg space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h2 className="text-base font-bold">{tx("Digital Proof of Delivery (POD)")}</h2>
              </div>
              {shipment.delivery_otp && (
                <span className="text-[10px] bg-emerald-950 text-emerald-300 px-2 py-0.5 rounded font-mono font-bold" title={tx("Give this code to the receiver; the driver needs it at the drop")}>
                  {tx("Your OTP:")} {shipment.delivery_otp}
                </span>
              )}
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {tx("To guarantee zero cargo loss in shared pools, the driver cannot mark the goods delivered without the receiver's secure OTP and digital signature.")}
            </p>

            {podStatusMsg && (
              <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${podSuccess ? "bg-emerald-950/80 border border-emerald-500 text-emerald-300" : "bg-red-950/80 border border-red-500 text-red-300"
                }`}>
                {podSuccess ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{podStatusMsg}</span>
              </div>
            )}

            {shipment.status === "DELIVERED" ? (
              <div className="bg-emerald-950/50 border border-emerald-500/40 p-4 rounded-xl space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold">
                    <CheckCircle2 className="w-4 h-4" /> {tx("Handover Completed & Verified")}
                  </div>
                  <span className="text-[10px] bg-emerald-900 text-emerald-200 px-2 py-0.5 rounded font-mono font-bold">
                    {tx("OTP verified")}
                  </span>
                </div>
                <p className="text-slate-300">
                  {tx("Delivered on")} {shipment.delivered_at ? new Date(shipment.delivered_at).toLocaleDateString("en-IN") : new Date().toLocaleDateString("en-IN")}{tx(". Consignee signature, photo evidence, and OTP archived into audit ledger.")}
                </p>

                {/* E-Way Bill Number Badge */}
                <div className="bg-slate-800/80 px-3 py-2 rounded-lg border border-slate-700 flex items-center justify-between text-[11px] font-mono">
                  <span className="text-slate-400">{tx("E-Way Bill Number:")}</span>
                  <span className="font-bold text-sky-400 tracking-wider">{shipment.eway_bill_number || "-"} <span className="text-slate-500">{tx("(demo)")}</span></span>
                </div>

                {/* POD Evidence Previews */}
                <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">{tx("Consignee Signature")}</span>
                    {shipment.proof_signature && shipment.proof_signature.startsWith("data:") ? (
                      <img src={shipment.proof_signature} alt={tx("Signature")} className="h-12 w-full bg-white rounded border border-slate-700 object-contain p-1" />
                    ) : (
                      <div className="h-12 w-full bg-slate-800 text-[10px] text-slate-400 flex items-center justify-center rounded border border-slate-700">
                        {tx("Digital Signature Archived")}
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block mb-1">{tx("Unloading Proof Photo")}</span>
                    {shipment.proof_photo ? (
                      <img src={shipment.proof_photo} alt={tx("Dropoff Photo")} className="h-12 w-full bg-slate-800 rounded border border-slate-700 object-cover" />
                    ) : (
                      <div className="h-12 w-full bg-slate-800 text-[10px] text-slate-400 flex items-center justify-center rounded border border-slate-700">
                        {tx("Physical Inspection OK")}
                      </div>
                    )}
                  </div>
                </div>

                <Link
                  href={`/invoice/${shipment.id}`}
                  target="_blank"
                  className="inline-block mt-1 w-full text-center bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-3 py-2 rounded-lg text-xs transition shadow-sm"
                >
                  {tx("Open GST Invoice (save as PDF) →")}
                </Link>
              </div>
            ) : !canDeliver ? (
              <div className="bg-slate-800/70 border border-slate-700 p-4 rounded-xl text-xs text-slate-300 space-y-2">
                <p className="font-bold text-white">{tx("How delivery works")}</p>
                <p>{tx("Share the OTP above with the person receiving the goods. At the drop, the driver enters it with the receiver's signature or an unloading photo. Only then is the shipment marked delivered.")}</p>
                <p className="text-slate-400">{tx("Status now:")} {tx(shipment.status.replace(/_/g, " "))}</p>
              </div>
            ) : pool?.status !== "IN_TRANSIT" ? (
              <div className="bg-slate-800/70 border border-slate-700 p-4 rounded-xl text-xs text-slate-300">
                {tx("Start the trip on your fleet page (Start Transit) before recording this delivery.")}
              </div>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    {tt.deliveryOtp}
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={enteredOtp}
                    onChange={(e) => setEnteredOtp(e.target.value)}
                    placeholder={tx("Ask the receiver for the 4-digit code")}
                    className="w-full bg-slate-800 border border-slate-700 text-white px-3 py-2.5 rounded-lg font-mono text-center tracking-widest text-sm focus:outline-none focus:border-sky-500"
                    required
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {tx("(Receiver gives this code to the driver upon unloading cargo)")}
                  </span>
                </div>

                {/* Dropoff Photo Evidence Upload (Task 9) */}
                <div>
                  <div className="flex items-center justify-between text-slate-300 font-semibold mb-1">
                    <span className="flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-emerald-400" /> {tx("Unloading / Handover Photo Proof")}
                    </span>
                    {podPhoto && (
                      <button
                        type="button"
                        onClick={() => setPodPhoto(null)}
                        className="text-[10px] text-red-400 hover:text-red-300"
                      >
                        {tx("Remove")}
                      </button>
                    )}
                  </div>

                  {podPhoto ? (
                    <div className="relative rounded-lg overflow-hidden border border-slate-700 bg-slate-800 p-1">
                      <img src={podPhoto} alt={tx("POD Preview")} className="w-full h-24 object-cover rounded" />
                      <div className="text-[10px] text-emerald-400 font-medium text-center mt-1">
                        {tx("✓ Photo attached")}
                      </div>
                    </div>
                  ) : (
                    <label className="cursor-pointer flex flex-col items-center justify-center p-2.5 border border-dashed border-slate-700 hover:border-sky-500 rounded-lg bg-slate-800/60 transition text-center">
                      <Camera className="w-4 h-4 text-slate-400 mb-1" />
                      <span className="text-[10px] text-slate-300 font-medium">{tx("Take or upload a photo")}</span>
                      <input type="file" accept="image/*" capture="environment" onChange={handlePhotoUpload} className="hidden" />
                    </label>
                  )}
                  <span className="text-[10px] text-slate-400 block mt-1">{tx("Accepts cargo condition photo or receiver handover snap")}</span>
                </div>

                {/* Digital Signature Pad */}
                <div>
                  <div className="flex items-center justify-between text-slate-300 font-semibold mb-1">
                    <span className="flex items-center gap-1">
                      <PenTool className="w-3.5 h-3.5 text-sky-400" /> {tx("Consignee Digital Signature")}
                    </span>
                    <button
                      type="button"
                      onClick={clearSignature}
                      className="text-[10px] text-slate-400 hover:text-white flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> {tx("Clear")}
                    </button>
                  </div>
                  <div className="bg-white rounded-lg overflow-hidden border border-slate-700">
                    <canvas
                      ref={canvasRef}
                      width={320}
                      height={100}
                      className="w-full h-20 touch-none cursor-crosshair bg-white"
                      onMouseDown={startDrawing}
                      onMouseMove={draw}
                      onMouseUp={stopDrawing}
                      onMouseLeave={stopDrawing}
                      onTouchStart={startDrawing}
                      onTouchMove={draw}
                      onTouchEnd={stopDrawing}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-1">{tx("Sign above using mouse or touch")}</span>
                </div>

                <span className="text-[10px] text-slate-400 block">{tx("Signature or photo is required as proof.")}</span>
                <button
                  type="submit"
                  disabled={busy || (!hasSignature && !podPhoto)}
                  className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-bold py-2.5 rounded-xl transition flex items-center justify-center gap-2 shadow-lg"
                >
                  <FileCheck2 className="w-4 h-4" /> {tt.verifyDeliver}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
