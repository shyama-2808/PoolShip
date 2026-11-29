"use client";

import { useT } from "@/lib/useStore";
import { useEffect, useState } from "react";
import Link from "next/link";
import { 
  Leaf, 
  Truck, 
  TrendingDown, 
  Fuel, 
  TreePine, 
  ArrowRight, 
  CheckCircle2,
  BarChart3,
  Globe2,
  Calendar
} from "lucide-react";
import { store, Pool, Analytics } from "@/lib/store";
import PageGuide from "@/components/layout/PageGuide";

import { useTx } from "@/lib/i18n";
export default function CarbonSavingsDashboard() {
  const tx = useTx();
  const tt = useT();
  const [pools, setPools] = useState<Pool[]>([]);
  const [activeCorridorFilter, setActiveCorridorFilter] = useState<string>("ALL");
  const [analytics, setAnalytics] = useState<Analytics | null>(null);

  useEffect(() => {
    const update = () => {
      setPools(store.getPools());
      store.getAnalytics().then(setAnalytics);
    };
    update();
    const unsub = store.subscribe(update);
    return () => unsub();
  }, []);

  // Platform totals from the backend (all pools); the ledger below lists the pools you can see
  const totalCo2SavedKg = analytics?.environmental_impact.total_co2_saved_kg ?? pools.reduce((acc, p) => acc + (p.co2_saved_kg || 0), 0);
  const totalDieselSavedL = analytics?.environmental_impact.total_diesel_saved_litres ?? pools.reduce((acc, p) => acc + (p.diesel_saved_litres || 0), 0);
  // Percent saved = saved / (what separate trucks would emit), pooled truck = km x 0.28 L/km x 2.68 kg/L
  const pooledCo2 = pools.reduce((acc, p) => acc + p.total_distance_km * 0.28 * 2.68, 0);
  const poolSaved = pools.reduce((acc, p) => acc + (p.co2_saved_kg || 0), 0);
  const pctSaved = poolSaved + pooledCo2 > 0 ? Math.round((100 * poolSaved) / (poolSaved + pooledCo2)) : null;
  const treesEquivalent = Math.round(totalCo2SavedKg / 21.77); // ~21.77 kg CO2 absorbed per mature tree/year

  const filteredPools = pools.filter((p) =>
    activeCorridorFilter === "ALL" ? true : p.corridor_name.includes(activeCorridorFilter)
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="page-header accent-emerald flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="icon-tile bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-2 rounded-xl">
              <Leaf className="w-5 h-5" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{tt.carbonTitle}</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {tx("How much pollution pooling saved, compared with every shipper hiring their own truck.")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-3 py-1.5 rounded-full flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> {tx("EPA / DEFRA Diesel Emission Factor Standard")}
          </span>
        </div>
      </div>

      <PageGuide id="carbon" accent="emerald" steps={[
        { title: "See the total", text: "The tiles add up CO₂, diesel and trees saved." },
        { title: "Learn the maths", text: "The dark box shows the three simple formulas." },
        { title: "Check each truck", text: "The list below shows the savings per pooled truck." },
      ]} />

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="stat-tile tile-emerald bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">{tt.totalCo2}</span>
            <Leaf className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-3xl font-black text-emerald-600">{Math.round(totalCo2SavedKg).toLocaleString("en-IN")} {tx("kg")}</p>
          <span className="text-xs text-slate-500">{tx("Across")} {analytics?.platform_metrics.total_pools ?? pools.length} {tx("consolidated pools")}</span>
        </div>

        <div className="stat-tile tile-sky bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">{tt.dieselSaved}</span>
            <Fuel className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-3xl font-black text-sky-600">{Math.round(totalDieselSavedL).toLocaleString("en-IN")} L</p>
          <span className="text-xs text-slate-500">{tx("Based on 0.28 L/km diesel truck baseline")}</span>
        </div>

        <div className="stat-tile tile-teal bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">{tx("Trees Equivalent")}</span>
            <TreePine className="w-4 h-4 text-teal-600" />
          </div>
          <p className="text-3xl font-black text-teal-600">{treesEquivalent.toLocaleString("en-IN")} {tx("Trees")}</p>
          <span className="text-xs text-slate-500">{tx("Annual carbon absorption offset")}</span>
        </div>

        <div className="stat-tile tile-indigo bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">{tx("Emission Reduction")}</span>
            <TrendingDown className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-3xl font-black text-indigo-600">{pctSaved === null ? tx("Log in") : `${pctSaved}%`}</p>
          <span className="text-xs text-slate-500">{tx("Lower footprint vs 1-truck-per-shipper")}</span>
        </div>
      </div>

      {/* Methodology & Calculation Formula Banner */}
      <div className="bg-gradient-to-r from-emerald-950 to-slate-900 text-white rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-bold text-emerald-300 flex items-center gap-2">
          <Globe2 className="w-5 h-5" /> {tx("How we count the savings")}
        </h3>
        <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
          {tx("Example: 3 shops each send 800 kg from Bangalore to Chennai. Alone, that is 3 trucks and 1,050 km. Pooled, it is 1 truck and about 365 km.")}
        </p>

        <div className="grid md:grid-cols-3 gap-4 pt-2 text-xs">
          <div className="bg-white/10 p-3 rounded-xl">
            <span className="text-emerald-400 font-bold block">{tx("1. Km saved")}</span>
            <span className="text-slate-200">{tx("(km × shippers) − km of the shared trip")}</span>
          </div>
          <div className="bg-white/10 p-3 rounded-xl">
            <span className="text-emerald-400 font-bold block">{tx("2. Diesel saved")}</span>
            <span className="text-slate-200">{tx("km saved × 0.28 litres per km")}</span>
          </div>
          <div className="bg-white/10 p-3 rounded-xl">
            <span className="text-emerald-400 font-bold block">{tx("3. CO₂ saved")}</span>
            <span className="text-slate-200">{tx("diesel saved × 2.68 kg per litre")}</span>
          </div>
        </div>
      </div>

      {/* Per-Pool Breakdown Table (Feature 6) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">{tx("Per-Pool Environmental Impact Ledger")}</h2>
            <p className="text-xs text-slate-500">{tx("Live data calculated from confirmed booking participants")}</p>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              onClick={() => setActiveCorridorFilter("ALL")}
              className={`px-3 py-1 rounded-lg font-semibold transition ${activeCorridorFilter === "ALL" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {tx("All Corridors")}
            </button>
            <button
              onClick={() => setActiveCorridorFilter("Chennai")}
              className={`px-3 py-1 rounded-lg font-semibold transition ${activeCorridorFilter === "Chennai" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {tx("Bangalore-Chennai")}
            </button>
            <button
              onClick={() => setActiveCorridorFilter("Bhiwandi")}
              className={`px-3 py-1 rounded-lg font-semibold transition ${activeCorridorFilter === "Bhiwandi" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"}`}
            >
              {tx("Surat-Mumbai")}
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {filteredPools.map((pool) => (
            <div key={pool.id} className="py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">{pool.pool_code}</span>
                  <span className="text-slate-500 font-semibold">{pool.corridor_name}</span>
                </div>
                <div className="flex items-center gap-3 text-slate-500">
                  <span>{tx("Distance:")} {pool.total_distance_km} {tx("km")}</span>
                  <span>{tx("Shippers Sharing:")} <strong>{pool.shippers_count} {tx("MSMEs")}</strong></span>
                  <span>{tx("Fill Rate:")} <strong>{pool.overall_utilization_pct}%</strong></span>
                </div>
              </div>

              <div className="flex items-center gap-6">
                <div className="text-right">
                  <span className="text-slate-400 block text-[11px]">{tx("CO₂ Prevented")}</span>
                  <span className="font-black text-emerald-600 text-base">
                    {pool.co2_saved_kg} {tx("kg")}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-slate-400 block text-[11px]">{tx("Diesel Conserved")}</span>
                  <span className="font-bold text-sky-600 text-base">
                    {pool.diesel_saved_litres} L
                  </span>
                </div>

                <Link
                  href={`/tracking/${pool.shipment_ids[0] || 101}`}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold px-3 py-1.5 rounded-lg transition"
                >
                  {tx("View Route →")}
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
