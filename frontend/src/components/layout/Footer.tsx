"use client";

import { useTx } from "@/lib/i18n";

export default function Footer() {
  const tx = useTx();
  return (
    <footer className="relative border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
      <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400 to-transparent" />
      <p>
        © 2026 <span className="font-bold text-slate-700">Pool<span className="text-sky-600">Ship</span></span> Technologies.{" "}
        {tx("Built for Indian MSMEs & Green Logistics.")}
      </p>
    </footer>
  );
}
