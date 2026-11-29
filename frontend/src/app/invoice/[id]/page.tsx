"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Printer } from "lucide-react";
import { useStore } from "@/lib/useStore";
import type { Invoice } from "@/lib/types";

import { useTx } from "@/lib/i18n";
const inr = (x: number) => `₹${x.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * GST tax invoice + consignment note for one shipment. "Save as PDF" uses the browser's
 * print dialog (choose "Save as PDF"), so no PDF library or server is needed.
 * The e-way bill number is a demo number: a real one comes from the GST e-way bill portal.
 */
export default function InvoicePage() {
  const tx = useTx();
  const store = useStore();
  const params = useParams();
  const [inv, setInv] = useState<Invoice | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!store.ready || !store.getCurrentUser()) return;
    store.getInvoice(Number(params?.id)).then((r) => (r.ok ? setInv(r.data!) : setError(r.message)));
  }, [store.ready, params?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <p className="max-w-3xl mx-auto py-16 text-center text-red-600">{error}</p>;
  if (!inv) return <p className="max-w-3xl mx-auto py-16 text-center text-slate-500">{tx("Preparing invoice...")}</p>;
  const s = inv.shipment, a = inv.amounts;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 print:p-0">
      <style>{`@media print { header, footer, .no-print { display: none !important; } body { background: white; } }`}</style>
      <div className="no-print flex justify-end mb-4">
        <button onClick={() => window.print()}
          className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-4 py-2 rounded-xl text-sm flex items-center gap-2">
          <Printer className="w-4 h-4" /> {tx("Save as PDF / Print")}
        </button>
      </div>
      <div className="bg-white border border-slate-300 rounded-xl p-8 space-y-6 text-sm text-slate-800 print:border-0">
        <div className="flex justify-between border-b pb-4">
          <div>
            <h1 className="text-2xl font-black">{tx("Pool")}<span className="text-sky-600">{tx("Ship")}</span> {tx("Freight Services")}</h1>
            <p className="text-xs text-slate-500">{tx("GST Tax Invoice & Consignment Note")}</p>
          </div>
          <div className="text-right text-xs space-y-0.5">
            <p><strong>{tx("Invoice:")}</strong> {inv.invoice_number}</p>
            <p><strong>{tx("Date:")}</strong> {new Date(inv.date).toLocaleDateString("en-IN")}</p>
            <p><strong>{tx("E-way bill:")}</strong> {inv.eway_bill_number} <span className="text-slate-400">{tx("(demo)")}</span></p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 text-xs">
          <div>
            <p className="font-bold uppercase text-slate-500 mb-1">{tx("Consignor (shipper)")}</p>
            <p className="font-semibold">{inv.shipper.company_name || inv.shipper.full_name}</p>
            <p>{tx("GSTIN:")} {inv.shipper.gst_number || "-"}</p>
            <p>{tx("From:")} {s.origin_address}</p>
          </div>
          <div>
            <p className="font-bold uppercase text-slate-500 mb-1">{tx("Carrier (transporter)")}</p>
            <p className="font-semibold">{inv.transporter ? inv.transporter.company_name || inv.transporter.full_name : "-"}</p>
            <p>{tx("Vehicle:")} {inv.truck ? `${inv.truck.registration_number} (${inv.truck.truck_type})` : "-"}</p>
            <p>{tx("Driver:")} {inv.truck ? `${inv.truck.driver_name} ${inv.truck.driver_phone}` : "-"}</p>
            <p>{tx("To:")} {s.destination_address}</p>
          </div>
        </div>

        <div className="text-xs bg-slate-50 rounded-lg p-3">
          <p><strong>{tx("Consignment:")}</strong> #{s.id} {s.title} ({s.goods_type}) · {s.weight_kg} {tx("kg ·")} {s.volume_cbm} m³</p>
          <p><strong>{tx("Declared value:")}</strong> {inr(s.declared_value || 0)} {tx("· Transit insurance:")} {s.has_insurance ? tx("Yes") : tx("No")}</p>
          {inv.pool && <p><strong>{tx("Pool:")}</strong> {inv.pool.pool_code} ({inv.pool.corridor_name}{tx(") · trip cost")} {inr(inv.pool.trip_cost)}, {inv.pool.shippers} {tx("shipments;")} {inv.pool.split_method === "space" ? tx("you pay for the space you use (share of capacity × part of the route)") : `split by ${inv.pool.split_method}`}</p>}
          <p><strong>{tx("Proof of delivery:")}</strong> {s.status === "DELIVERED" ? tx("OTP verified on {date}", { date: new Date(s.delivered_at || inv.date).toLocaleString("en-IN") }) : tx(s.status.replace(/_/g, " "))}</p>
        </div>

        <table className="w-full text-xs">
          <tbody className="divide-y">
            <tr><td className="py-1.5">{tx("Pooled freight share")}</td><td className="text-right">{inr(a.freight)}</td></tr>
            <tr><td className="py-1.5">{tx("Transit insurance premium (0.75% of declared value)")}</td><td className="text-right">{inr(a.insurance)}</td></tr>
            <tr><td className="py-1.5">{tx("CGST 6% on freight")}</td><td className="text-right">{inr(a.cgst)}</td></tr>
            <tr><td className="py-1.5">{tx("SGST 6% on freight")}</td><td className="text-right">{inr(a.sgst)}</td></tr>
            <tr className="font-black text-sm"><td className="py-2">{tx("Total payable")}</td><td className="text-right">{inr(a.total)}</td></tr>
          </tbody>
        </table>
        <p className="text-[10px] text-slate-400">{tx("Payment: mock gateway (demo). Thank you for shipping green with PoolShip.")}</p>
      </div>
    </div>
  );
}
