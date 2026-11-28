"use client";

import Link from "next/link";
import { Activity, ArrowRight, MapPin, Truck } from "lucide-react";
import { useStore } from "@/lib/useStore";

import { useTx } from "@/lib/i18n";
// Colour for each status chip, so a moving load stands out from one still waiting
const STATUS_STYLE: Record<string, string> = {
  IN_TRANSIT: "bg-amber-100 text-amber-800 border-amber-200",
  DELIVERED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  POOLED: "bg-sky-100 text-sky-800 border-sky-200",
};

/** Pick a shipment to track: the shipper's own, or the loads on the transporter's trucks. */
export default function TrackingIndex() {
  const tx = useTx();
  const store = useStore();
  const list = store.getShipments().filter((s) => s.pool_id);
  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-6">
      <div className="page-header accent-amber flex items-center gap-3">
        <div className="icon-tile bg-gradient-to-br from-amber-400 to-orange-500 text-white p-2 rounded-xl">
          <Activity className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-2xl font-black text-slate-900">{tx("Live Tracking")}</h1>
          <p className="text-sm text-slate-500">{tx("Pick a consignment to see its truck on the map and its delivery timeline.")}</p>
        </div>
      </div>
      {list.length === 0 && (
        <p className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
          {tx("Nothing on a truck yet. Book a truck share first; it shows up here.")}
        </p>
      )}
      <div className="space-y-3">
        {list.map((s) => {
          const p = store.getPoolById(s.pool_id!);
          const moving = s.status === "IN_TRANSIT";
          return (
            <Link key={s.id} href={`/tracking/${s.id}`}
              className="group flex items-center gap-4 bg-white border border-slate-200 hover:border-amber-400 hover:shadow-lg hover:-translate-y-0.5 rounded-2xl p-4 text-sm transition duration-200">
              <div className={`relative shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${moving ? "bg-amber-100 text-amber-600" : "bg-slate-100 text-slate-500"}`}>
                <Truck className="w-5 h-5" />
                {moving && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                    <span className="animate-ping-soft absolute inline-flex h-full w-full rounded-full bg-amber-500" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 truncate">#{s.id} {s.title}</span>
                  <span className={`shrink-0 text-[11px] font-bold border px-2 py-0.5 rounded-full ${STATUS_STYLE[s.status] || "bg-slate-100 text-slate-700 border-slate-200"}`}>
                    {tx(s.status.replace(/_/g, " "))}
                  </span>
                </div>
                <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                  <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                  <span className="font-semibold text-slate-600">{p?.pool_code}</span> · {s.origin_address} → {s.destination_address}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-amber-500 group-hover:translate-x-1 transition shrink-0" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
