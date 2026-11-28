"use client";

import { useEffect, useState } from "react";
import { Leaf, Pause, Play, RotateCcw } from "lucide-react";

import { useTx } from "@/lib/i18n";
/**
 * A looping, self-explaining animation of freight pooling:
 * one truck drives a highway, picks up three small businesses' parcels,
 * fills up, and the trip cost is split by the space each parcel takes.
 *
 * Example numbers use the same formula as the savings calculator below it:
 * share = (parcel kg / 4000 kg truck) x trip cost.
 */

const TRIP_COST = 15750; // 350 km x ₹45/km, a 4-ton truck
const CAPACITY_KG = 4000;
const CO2_SAVED_KG = 525; // two fewer 350 km trips x 0.28 L/km x 2.68 kg CO2 per litre

const SHIPPERS = [
  { name: "Textile shop", kg: 1200, x: 230, color: "#0ea5e9", soft: "#e0f2fe" },
  { name: "Auto parts unit", kg: 1000, x: 410, color: "#8b5cf6", soft: "#ede9fe" },
  { name: "Spice exporter", kg: 1400, x: 590, color: "#f59e0b", soft: "#fef3c7" },
];
const share = (kg: number) => Math.round((kg / CAPACITY_KG) * TRIP_COST);
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// One entry per scene: where the truck is, how many parcels are on board, and the caption
const SCENES = [
  { truckX: 40, loaded: 0, title: "3 businesses, 3 half-empty trucks?", text: "Each one has a small load going the same way." },
  { truckX: 205, loaded: 1, title: "Pick up #1", text: "One truck collects the textile shop's parcel." },
  { truckX: 385, loaded: 2, title: "Pick up #2", text: "Same truck, same road: the auto parts join in." },
  { truckX: 565, loaded: 3, title: "Pick up #3", text: "The spice exporter fills the remaining space." },
  { truckX: 640, loaded: 3, title: "One trip instead of three", text: "The truck is almost full. Less diesel, less CO₂." },
  { truckX: 640, loaded: 3, title: "Everyone pays only for their space", text: "The trip cost is split by how much room each parcel takes." },
];
const SCENE_MS = 2600;

export default function PoolingStory() {
  const tx = useTx();
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    // People who prefer less motion get the final, fully explained scene
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setScene(SCENES.length - 1);
      setPlaying(false);
    }
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setScene((s) => (s + 1) % SCENES.length), scene === SCENES.length - 1 ? SCENE_MS * 2 : SCENE_MS);
    return () => clearTimeout(id);
  }, [scene, playing]);

  const s = SCENES[scene];
  const loadedKg = SHIPPERS.slice(0, s.loaded).reduce((a, x) => a + x.kg, 0);
  const fillPct = Math.round((loadedKg / CAPACITY_KG) * 100);
  const showSplit = scene === SCENES.length - 1;

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl shadow-sky-900/10 overflow-hidden">
      {/* Caption */}
      <div className="px-5 pt-5 flex items-start justify-between gap-3">
        <div key={scene} className="story-caption min-h-[52px]">
          <p className="text-base sm:text-lg font-black text-slate-900">{tx(s.title)}</p>
          <p className="text-sm text-slate-500">{tx(s.text)}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setPlaying((p) => !p)}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
            aria-label={playing ? tx("Pause animation") : tx("Play animation")}
            title={playing ? tx("Pause") : tx("Play")}
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            onClick={() => { setScene(0); setPlaying(true); }}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
            aria-label={tx("Restart animation")}
            title={tx("Restart")}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scene */}
      <svg viewBox="0 66 800 172" className="w-full block" role="img"
        aria-label={tx("A truck drives along a highway, picks up parcels from three businesses, and their costs are split by space used")}>
        {/* sky + hills */}
        <defs>
          <linearGradient id="storySky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f0f9ff" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
        </defs>
        <rect y="66" width="800" height="172" fill="url(#storySky)" />
        <path d="M0 175 Q 120 120 240 165 T 480 160 T 800 150 V 190 H 0 Z" fill="#dcfce7" />
        <path d="M0 185 Q 160 150 320 180 T 640 175 T 800 170 V 190 H 0 Z" fill="#bbf7d0" />
        <circle cx="700" cy="100" r="16" fill="#fde68a" />

        {/* road */}
        <rect x="0" y="188" width="800" height="44" fill="#334155" />
        <line x1="0" y1="210" x2="800" y2="210" stroke="#f8fafc" strokeWidth="3" strokeDasharray="18 14"
          className={playing && !showSplit && scene !== 0 ? "animate-road" : ""} />

        {/* start + destination flags */}
        <g>
          <rect x="22" y="140" width="3" height="48" fill="#64748b" />
          <path d="M25 140 h26 l-6 8 l6 8 h-26 z" fill="#0ea5e9" />
          <text x="22" y="132" fontSize="12" fontWeight="700" fill="#475569">{tx("Bangalore")}</text>
        </g>
        <g>
          <rect x="772" y="140" width="3" height="48" fill="#64748b" />
          <path d="M775 140 h-26 l6 8 l-6 8 h26 z" fill="#10b981" />
          <text x="778" y="132" fontSize="12" fontWeight="700" fill="#475569" textAnchor="end">{tx("Chennai")}</text>
        </g>

        {/* the three businesses, each with its parcel waiting outside */}
        {SHIPPERS.map((sh, i) => {
          const picked = s.loaded > i;
          return (
            <g key={sh.name}>
              {/* little shop */}
              <rect x={sh.x - 34} y={118} width="52" height="40" rx="3" fill="#fff" stroke="#cbd5e1" />
              <path d={`M${sh.x - 38} 120 L${sh.x - 8} 98 L${sh.x + 22} 120 Z`} fill={sh.color} />
              <rect x={sh.x - 14} y={136} width="12" height="22" fill={sh.soft} stroke="#cbd5e1" />
              <text x={sh.x - 8} y={84} fontSize="12" fontWeight="700" fill="#334155" textAnchor="middle">{tx(sh.name)}</text>
              {/* parcel: sits by the road, then hops into the truck */}
              <g
                style={{
                  transform: picked ? "translate(0px, -30px) scale(0.2)" : "translate(0px, 0px) scale(1)",
                  opacity: picked ? 0 : 1,
                  transformOrigin: `${sh.x + 34}px 172px`,
                  transition: "transform 0.6s cubic-bezier(.5,-0.4,.5,1.4), opacity 0.6s ease",
                }}
              >
                <rect x={sh.x + 22} y={160} width="24" height="24" rx="3" fill={sh.color} />
                <line x1={sh.x + 34} y1={160} x2={sh.x + 34} y2={184} stroke="#ffffff" strokeOpacity="0.6" strokeWidth="2" />
              </g>
              <text x={sh.x + 34} y={155} fontSize="10" fontWeight="700" fill="#64748b" textAnchor="middle"
                style={{ opacity: picked ? 0 : 1, transition: "opacity .4s" }}>{sh.kg} {tx("kg")}</text>
            </g>
          );
        })}

        {/* the truck */}
        <g style={{ transform: `translateX(${s.truckX}px)`, transition: scene === 0 ? "none" : "transform 1.6s cubic-bezier(.45,0,.25,1)" }}>
          <g className={playing && !showSplit ? "animate-truck-bob" : ""}>
            {/* cargo box: fills from the back with each shipper's colour */}
            <rect x="0" y="146" width="84" height="44" rx="4" fill="#f1f5f9" stroke="#0369a1" strokeWidth="2.5" />
            {SHIPPERS.map((sh, i) => {
              const before = SHIPPERS.slice(0, i).reduce((a, x) => a + x.kg, 0);
              const w = (sh.kg / CAPACITY_KG) * 80;
              const x = 2 + (before / CAPACITY_KG) * 80;
              return (
                <rect key={sh.name} x={x} y={148} height={40} width={w} rx="2" fill={sh.color}
                  style={{ transform: s.loaded > i ? "scaleY(1)" : "scaleY(0)", transformOrigin: "0 188px", transition: "transform .5s ease .35s" }} />
              );
            })}
            {/* cab */}
            <path d="M86 160 h22 l14 14 v16 h-36 z" fill="#0284c7" />
            <rect x="94" y="164" width="14" height="10" rx="1.5" fill="#bae6fd" />
            {/* wheels */}
            {[18, 64, 106].map((cx) => (
              <g key={cx}>
                <circle cx={cx} cy="194" r="9" fill="#0f172a" />
                <circle cx={cx} cy="194" r="3.5" fill="#94a3b8" />
              </g>
            ))}
          </g>
        </g>
      </svg>

      {/* Fill meter + outcome */}
      <div className="px-5 pb-5 pt-3 space-y-3">
        <div>
          <div className="flex justify-between text-xs font-bold text-slate-500 mb-1">
            <span>{tx("Truck space used")}</span>
            <span className={fillPct >= 80 ? "text-emerald-600" : "text-slate-700"}>{fillPct}{tx("% full")}</span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
            {SHIPPERS.map((sh, i) => (
              <div key={sh.name} className="h-full transition-[width] duration-700 ease-out"
                style={{ width: s.loaded > i ? `${(sh.kg / CAPACITY_KG) * 100}%` : "0%", background: sh.color }} />
            ))}
          </div>
        </div>

        <div className={`grid grid-cols-3 gap-2 transition-all duration-500 ${showSplit ? "opacity-100 translate-y-0" : "opacity-40"}`}>
          {SHIPPERS.map((sh) => (
            <div key={sh.name} className="rounded-xl border px-2.5 py-2" style={{ borderColor: sh.color + "55", background: sh.soft }}>
              <p className="text-[11px] font-bold text-slate-700 truncate">{tx(sh.name)}</p>
              <p className="text-base font-black text-slate-900 leading-tight">{showSplit ? inr(share(sh.kg)) : "…"}</p>
              <p className="text-[10px] text-slate-500">
                {showSplit ? <>{tx("instead of")} <span className="line-through">{inr(TRIP_COST)}</span></> : tx("{n}% of the truck", { n: Math.round((sh.kg / CAPACITY_KG) * 100) })}
              </p>
            </div>
          ))}
        </div>

        <div className={`flex items-center justify-center gap-2 text-sm font-bold rounded-xl py-2 transition-all duration-500 ${showSplit || scene === 4 ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-400"}`}>
          <Leaf className="w-4 h-4" /> {CO2_SAVED_KG} {tx("kg CO₂ saved: 2 fewer trucks on the road")}
        </div>

        {/* scene dots */}
        <div className="flex justify-center gap-1.5">
          {SCENES.map((_, i) => (
            <button key={i} onClick={() => { setScene(i); setPlaying(false); }}
              aria-label={tx("Show step {n}", { n: i + 1 })}
              className={`h-1.5 rounded-full transition-all ${i === scene ? "w-6 bg-sky-600" : "w-1.5 bg-slate-300 hover:bg-slate-400"}`} />
          ))}
        </div>
      </div>
    </div>
  );
}
