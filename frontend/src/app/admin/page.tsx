"use client";

import { useT } from "@/lib/useStore";
import { useEffect, useState } from "react";
import Link from "next/link";
import { 
  ShieldCheck, 
  TrendingUp, 
  Leaf, 
  Truck, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle,
  FileText,
  UserCheck,
  Scale,
  Building,
  RefreshCw,
  Search,
  MessageSquare
} from "lucide-react";
import { store, User, Dispute, Pool, Shipment, Truck as TruckType, Analytics } from "@/lib/store";
import PageGuide from "@/components/layout/PageGuide";

import { useTx } from "@/lib/i18n";
// One colour per pool status so the bar chart reads at a glance
const STATUS_BAR: Record<string, string> = {
  OPEN: "from-slate-500 to-slate-300",
  MATCHED: "from-sky-600 to-sky-400",
  OPTIMIZED: "from-violet-600 to-violet-400",
  LOCKED: "from-indigo-600 to-indigo-400",
  IN_TRANSIT: "from-amber-500 to-amber-300",
  COMPLETED: "from-emerald-600 to-emerald-400",
  CANCELLED: "from-rose-500 to-rose-300",
};

const inr = (x: number) => `₹${Math.round(x).toLocaleString("en-IN")}`;

export default function AdminDashboard() {
  const tx = useTx();
  const tt = useT();
  const [users, setUsers] = useState<User[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [pools, setPools] = useState<Pool[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [trucks, setTrucks] = useState<TruckType[]>([]);

  // Resolution Notes for disputes
  const [resolvingDisputeId, setResolvingDisputeId] = useState<number | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const flash = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 5000);
  };

  useEffect(() => {
    const update = () => {
      setUsers(store.getUsers());
      setDisputes(store.getDisputes());
      setPools(store.getPools());
      setShipments(store.getShipments());
      setTrucks(store.getTrucks());
      store.getAnalytics().then(setAnalytics);
    };
    update();
    const unsub = store.subscribe(update);
    return () => unsub();
  }, []);

  const unverifiedUsers = users.filter((u) => !u.is_verified && u.role !== "ADMIN");
  const m = analytics?.platform_metrics;
  const totalCo2Kg = analytics?.environmental_impact.total_co2_saved_kg ?? pools.reduce((acc, p) => acc + (p.co2_saved_kg || 0), 0);
  const totalSpendSaved = m?.money_saved_inr ?? 0;
  const avgUtilization = Math.round(m?.average_truck_utilization_pct ?? 0);
  const topRoutes = analytics?.top_routes || [];
  const maxRoute = Math.max(1, ...topRoutes.map((r) => r.shipments));
  // Offline mode has no pools_by_status, so count the pools we already have
  const byStatus = Object.entries(
    m?.pools_by_status && Object.keys(m.pools_by_status).length
      ? m.pools_by_status
      : pools.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.status]: (acc[p.status] || 0) + 1 }), {})
  );
  const maxStatus = Math.max(1, ...byStatus.map(([, n]) => n));

  const handleApproveKyc = async (userId: number) => {
    const res = await store.decideKyc(userId, true);
    flash(res.ok, res.ok ? "GSTIN verified. The user can now book pool shares." : res.message);
  };

  const handleRejectKyc = async (userId: number) => {
    const note = prompt(tx("Why is the document rejected? (the user sees this)"), tx("Document unclear or GSTIN does not match"));
    if (note === null) return;
    const res = await store.decideKyc(userId, false, note);
    flash(res.ok, res.message);
  };

  const handleResolveDispute = async (id: number, status: "APPROVED" | "REJECTED") => {
    const res = await store.updateDisputeStatus(id, status, adminNotes || "Adjudicated by platform operations surveyor.");
    flash(res.ok, res.message);
    setResolvingDisputeId(null);
    setAdminNotes("");
  };

  const handleReset = async () => {
    if (!confirm(tx("Wipe all data and load the demo data again? Everything added since will be lost."))) return;
    const res = await store.resetToSample();
    flash(res.ok, res.message);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      {/* Top Header */}
      <div className="page-header accent-emerald flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="icon-tile bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-2 rounded-xl font-bold">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{tt.adminTitle}</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {tx("Approve new businesses, settle damage claims, and see how the platform is doing.")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={handleReset} className="text-xs bg-white hover:bg-slate-100 text-slate-600 font-bold px-3 py-1.5 rounded-lg border border-slate-300 flex items-center gap-1" title={tx("Load the demo data again")}>
            <RefreshCw className="w-3.5 h-3.5" /> {tt.resetDemo}
          </button>
          <span className="text-xs bg-slate-100 text-slate-700 font-bold px-3 py-1.5 rounded-lg border border-slate-200">
            {unverifiedUsers.length} {tx("Pending Verifications ·")} {disputes.filter((d) => d.status === "UNDER_INVESTIGATION").length} {tx("Active Claims")}
          </span>
        </div>
      </div>

      {toast && (
        <div className={`p-3 rounded-xl text-sm border ${toast.ok ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-800"}`}>
          {toast.text}
        </div>
      )}

      <PageGuide id="admin" accent="emerald" steps={[
        { title: "Check the numbers", text: "The tiles show pools, truck fill, CO₂ and money saved." },
        { title: "Approve businesses", text: "New shippers can't book until you approve their GSTIN." },
        { title: "Settle claims", text: "Open a damage claim, add a note, approve or reject it." },
      ]} />

      {/* Analytics KPI Ribbon (Feature 13) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="stat-tile tile-slate bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-semibold uppercase text-slate-400">{tx("Total Consolidations (Pools)")}</p>
          <p className="text-3xl font-black text-slate-900">{m?.total_pools ?? pools.length}</p>
          <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" /> {tx("High fill corridor routes")}
          </span>
        </div>

        <div className="stat-tile tile-sky bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-semibold uppercase text-slate-400">{tx("Avg. Fleet Fill Rate")}</p>
          <p className="text-3xl font-black text-sky-600">{avgUtilization}%</p>
          <span className="text-xs text-slate-500">{tx("average over all pools (engine packing)")}</span>
        </div>

        <div className="stat-tile tile-emerald bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-semibold uppercase text-slate-400">{tx("CO₂ Reductions (DEFRA)")}</p>
          <p className="text-3xl font-black text-emerald-600">{Math.round(totalCo2Kg)} {tx("kg")}</p>
          <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
            <Leaf className="w-3.5 h-3.5" /> ~{Math.round(totalCo2Kg / 21.77)} {tx("Trees Equivalent")}
          </span>
        </div>

        <div className="stat-tile tile-indigo bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-semibold uppercase text-slate-400">{tx("Est. MSME Freight Saved")}</p>
          <p className="text-3xl font-black text-indigo-600">{inr(totalSpendSaved)}</p>
          <span className="text-xs text-slate-500">{tx("vs each shipper hiring a truck alone ·")} {m?.total_shipments_pooled ?? 0} {tx("pooled consignments")}</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-8">
        {/* KYC & GSTIN Verification Queue (Feature 8) */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Building className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-bold text-slate-900">{tt.kycQueue}</h2>
            </div>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2.5 py-0.5 rounded-full">
              {unverifiedUsers.length} {tx("Pending")}
            </span>
          </div>

          <p className="text-xs text-slate-500">
            {tx("In accordance with platform safety policies, businesses with unverified GSTIN are blocked from confirming pool bookings.")}
          </p>

          {unverifiedUsers.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs bg-slate-50 rounded-xl">
              {tx("All registered MSME shippers and transporters are verified.")}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 space-y-3">
              {unverifiedUsers.map((u) => (
                <div key={u.id} className="pt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <h4 className="font-bold text-slate-900">{u.company_name || u.full_name}</h4>
                    <div className="text-slate-500 space-y-0.5 mt-0.5">
                      <p>{tx("Role:")} <strong className="text-slate-700">{u.role}</strong> {tx("· Email:")} {u.email}</p>
                      <p>{tx("GSTIN:")} <span className="font-mono text-slate-900 font-bold">{u.gst_number || tx("not given")}</span> {tx("· KYC:")} <strong>{u.kyc_status || "NOT_SUBMITTED"}</strong></p>
                      {u.kyc_document ? (
                        <a href={u.kyc_document} download={u.kyc_document_name || "kyc-document"} target="_blank" rel="noreferrer"
                          className="text-sky-600 font-bold hover:underline inline-flex items-center gap-1">
                          <FileText className="w-3 h-3" /> {u.kyc_document_name || tx("Uploaded document")}
                        </a>
                      ) : (
                        <p className="text-amber-700">{tx("No document uploaded yet")}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleApproveKyc(u.id)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg transition shadow-sm flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> {tt.approveGstin}
                    </button>
                    <button
                      onClick={() => handleRejectKyc(u.id)}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold px-2.5 py-1.5 rounded-lg transition"
                    >
                      {tx("Reject")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dispute Resolution Desk (Feature 12) */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-red-600" />
              <h2 className="text-base font-bold text-slate-900">{tt.disputeDesk}</h2>
            </div>
            <span className="text-xs bg-red-100 text-red-800 font-bold px-2.5 py-0.5 rounded-full">
              {disputes.length} {tx("Total Claims")}
            </span>
          </div>

          <div className="space-y-3 max-h-[420px] overflow-y-auto">
            {disputes.map((d) => (
              <div key={d.id} className="p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 text-sm">{tx("Claim #")}{d.id}: {d.claim_type}</span>
                  <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                    d.status === "APPROVED" ? "bg-emerald-100 text-emerald-800" :
                    d.status === "REJECTED" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"
                  }`}>
                    {tx(d.status.replace(/_/g, " "))}
                  </span>
                </div>

                <div className="text-slate-600 space-y-0.5">
                  <p><strong>{tx("Claimant:")}</strong> {d.shipper_name} · <strong>{tx("Against:")}</strong> {d.transporter_name}</p>
                  <p><strong>{tx("Amount:")}</strong> ₹{d.claimed_amount.toLocaleString("en-IN")}</p>
                  <p className="italic text-slate-500">"{d.description}"</p>
                  {d.photo_url?.startsWith("data:") && (
                    <a href={d.photo_url} target="_blank" rel="noreferrer"><img src={d.photo_url} alt={tx("Evidence")} className="h-20 rounded border mt-1" /></a>
                  )}
                  {d.admin_notes && (
                    <p className="text-indigo-900 font-medium bg-indigo-50 p-2 rounded-lg mt-1">
                      {tx("Admin Note:")} {d.admin_notes}
                    </p>
                  )}
                </div>

                {d.status === "UNDER_INVESTIGATION" && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    {resolvingDisputeId === d.id ? (
                      <div className="w-full space-y-2">
                        <input
                          type="text"
                          placeholder={tx("Enter settlement terms or surveyor findings...")}
                          value={adminNotes}
                          onChange={(e) => setAdminNotes(e.target.value)}
                          className="w-full p-2 border border-slate-300 rounded-lg text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => handleResolveDispute(d.id, "APPROVED")}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1 rounded-lg"
                          >
                            {tx("Approve Settlement")}
                          </button>
                          <button
                            onClick={() => handleResolveDispute(d.id, "REJECTED")}
                            className="bg-red-600 hover:bg-red-700 text-white font-bold px-3 py-1 rounded-lg"
                          >
                            {tx("Dismiss Claim")}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        onClick={() => setResolvingDisputeId(d.id)}
                        className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-3 py-1.5 rounded-lg"
                      >
                        {tx("Adjudicate Claim →")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts (Feature 13) */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-3">
          <h3 className="text-base font-bold text-slate-900">{tt.mostUsedRoutes}</h3>
          {topRoutes.length === 0 && <p className="text-xs text-slate-400">{tx("No pools yet.")}</p>}
          {topRoutes.map((r) => (
            <div key={r.route} className="text-xs space-y-1">
              <div className="flex justify-between"><span className="font-semibold text-slate-800">{r.route}</span><span>{r.shipments} {tx("shipments ·")} {r.pools} {tx("pools ·")} {Math.round(r.co2_saved_kg)} {tx("kg CO₂")}</span></div>
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                <div className="bg-gradient-to-r from-sky-500 to-cyan-400 h-full rounded-full" style={{ width: `${(100 * r.shipments) / maxRoute}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-3">
          <h3 className="text-base font-bold text-slate-900">{tt.poolsByStatus}</h3>
          <div className="flex items-end gap-4 h-40 border-b border-slate-200 pt-2">
            {byStatus.map(([st, n]) => (
              <div key={st} className="flex-1 flex flex-col items-center justify-end h-full">
                <span className="text-xs font-bold text-slate-700">{n}</span>
                <div className={`w-full rounded-t-lg bg-gradient-to-t ${STATUS_BAR[st] || "from-indigo-600 to-indigo-400"} shadow-sm`} style={{ height: `${(100 * n) / maxStatus}%` }} />
              </div>
            ))}
          </div>
          <div className="flex gap-4 text-[10px] text-slate-500">
            {byStatus.map(([st]) => <span key={st} className="flex-1 text-center">{tx(st.replace(/_/g, " "))}</span>)}
          </div>
          <p className="text-xs text-slate-500">{tx("Freight booked:")} <strong>{inr(m?.freight_booked_inr ?? 0)}</strong> · {m?.shippers ?? users.filter((u) => u.role === "SHIPPER").length} {tx("shippers,")} {m?.transporters ?? users.filter((u) => u.role === "TRANSPORTER").length} {tx("transporters")}</p>
        </div>
      </div>

      {/* Top Corridors & Stored Analytics Table (Feature 13) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900">{tx("Highest Volume Highway Corridors & Capacity Health")}</h3>
        
        <div className="grid md:grid-cols-3 gap-4">
          {pools.map((p) => (
            <div key={p.id} className="p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
              <span className="font-bold text-indigo-700 block">{p.pool_code}</span>
              <h4 className="font-bold text-slate-900 text-sm">{p.corridor_name}</h4>
              <p className="text-slate-500">{tx("Shippers:")} {p.shippers_count} {tx("MSMEs · Distance:")} {p.total_distance_km} {tx("km")}</p>
              
              <div className="space-y-1 pt-1">
                <div className="flex justify-between">
                  <span>{tx("Capacity Utilization:")}</span>
                  <span className="font-bold text-indigo-600">{p.overall_utilization_pct}%</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div className="bg-gradient-to-r from-indigo-600 to-violet-400 h-full rounded-full" style={{ width: `${p.overall_utilization_pct}%` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
