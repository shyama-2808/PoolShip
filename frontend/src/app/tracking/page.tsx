"use client";

import Link from "next/link";
import { Activity } from "lucide-react";
import { useStore } from "@/lib/useStore";

/** Pick a shipment to track: the shipper's own, or the loads on the transporter's trucks. */
export default function TrackingIndex() {
  const store = useStore();
  const list = store.getShipments().filter((s) => s.pool_id);
  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-4">
      <h1 className="text-2xl font-black text-slate-900 flex items-center gap-2">
        <Activity className="w-6 h-6 text-amber-500" /> Live Tracking
      </h1>
      {list.length === 0 && (
        <p className="bg-white border border-slate-200 rounded-2xl p-6 text-sm text-slate-500">
          Nothing on a truck yet. Book a truck share first; it shows up here.
        </p>
      )}
      <div className="space-y-2">
        {list.map((s) => {
          const p = store.getPoolById(s.pool_id!);
          return (
            <Link key={s.id} href={`/tracking/${s.id}`}
              className="block bg-white border border-slate-200 hover:border-amber-400 rounded-xl p-4 text-sm transition">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">#{s.id} {s.title}</span>
                <span className="text-xs font-bold bg-slate-100 px-2 py-0.5 rounded">{s.status.replace("_", " ")}</span>
              </div>
              <p className="text-xs text-slate-500">{p?.pool_code} · {s.origin_address} → {s.destination_address}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
