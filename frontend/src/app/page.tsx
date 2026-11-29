"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Truck,
  Leaf,
  ShieldCheck,
  Boxes,
  ArrowRight,
  CheckCircle2,
  TrendingUp,
  FileText,
  Package,
} from "lucide-react";
import { store as mockStore } from "@/lib/store";
import { translations, Locale } from "@/locales/translations";
import PoolingStory from "@/components/home/PoolingStory";

import { useTx } from "@/lib/i18n";
export default function HomePage() {
  const tx = useTx();
  const [weight, setWeight] = useState(1500); // 1.5 tons
  const [distance, setDistance] = useState(350); // 350 km (e.g. Bangalore -> Chennai)
  const [lang, setLang] = useState<Locale>("en");

  useEffect(() => {
    const update = () => {
      setLang(mockStore.getLanguage());
    };
    update();
    const unsub = mockStore.subscribe(update);
    return () => unsub();
  }, []);

  const t = translations[lang] || translations.en;

  // Live calculator
  const fullTruckCost = distance * 45; // ~₹15,750
  const pooledShare = Math.round((weight / 4000) * fullTruckCost);
  const savings = fullTruckCost - pooledShare;
  const co2AvoidedKg = Math.round(distance * 0.28 * 2.68 * 0.65); // ~65% trip reduction
  const sharePct = Math.round((weight / 4000) * 100);

  return (
    <div className="space-y-20 pb-20">
      {/* Hero: short promise on the left, the pooling animation explains it on the right */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-sky-50 via-white to-slate-50 py-12 sm:py-16">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="animate-blob absolute -top-24 -left-24 h-80 w-80 rounded-full bg-sky-300/30 blur-3xl" />
          <div className="animate-blob absolute top-20 right-0 h-96 w-96 rounded-full bg-emerald-300/25 blur-3xl" style={{ animationDelay: "-5s" }} />
          <div className="absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)] opacity-60" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-6 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 bg-white/80 backdrop-blur border border-sky-200 text-sky-800 text-xs font-bold px-3 py-1.5 rounded-full shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping-soft absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              {tx("Truck sharing for small businesses")}
            </div>

            <h1 className="text-4xl sm:text-5xl font-black text-slate-900 tracking-tight leading-[1.1]">
              {tx("Share a truck.")}<br />
              {tx("Pay for")} <span className="text-gradient whitespace-nowrap">{tx("your space")}</span> {tx("only.")}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 max-w-xl mx-auto lg:mx-0">
              {tx("Small loads going the same way ride together in one truck. Everyone pays less, and fewer trucks means less pollution.")}
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3">
              <Link
                href="/shipper"
                className="group bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-bold px-6 py-3.5 rounded-xl shadow-lg shadow-sky-600/25 hover:shadow-sky-600/40 transition flex items-center gap-2"
              >
                <Package className="w-4 h-4" /> {tx("I want to send goods")}
                <ArrowRight className="w-4 h-4 transition group-hover:translate-x-1" />
              </Link>
              <Link
                href="/transporter"
                className="bg-white hover:bg-slate-50 text-slate-700 font-bold px-6 py-3.5 rounded-xl border border-slate-300 shadow-sm hover:shadow transition flex items-center gap-2"
              >
                <Truck className="w-4 h-4 text-indigo-600" /> {tx("I own a truck")}
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-slate-500 font-medium">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> {tx("Verified businesses")}</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> {tx("Live tracking")}</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> {tx("GST invoice")}</span>
            </div>
          </div>

          <div className="lg:col-span-7">
            <PoolingStory />
          </div>
        </div>

        {/* Quick numbers */}
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 md:grid-cols-4 gap-4 pt-12">
          {[
            { v: "35–50%", l: "cheaper than a truck alone", Icon: TrendingUp, c: "text-sky-600", bg: "bg-sky-100", tile: "tile-sky" },
            { v: "85%+", l: "of truck space used", Icon: Boxes, c: "text-emerald-600", bg: "bg-emerald-100", tile: "tile-emerald" },
            { v: "~62%", l: "less CO₂", Icon: Leaf, c: "text-teal-600", bg: "bg-teal-100", tile: "tile-teal" },
            { v: "100%", l: "GST invoices + delivery proof", Icon: FileText, c: "text-indigo-600", bg: "bg-indigo-100", tile: "tile-indigo" },
          ].map(({ v, l, Icon, c, bg, tile }) => (
            <div key={v} className={`stat-tile ${tile} bg-white/90 backdrop-blur p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-3`}>
              <div className={`${bg} ${c} p-2.5 rounded-xl shrink-0`}><Icon className="w-5 h-5" /></div>
              <div className="text-left">
                <p className={`text-xl sm:text-2xl font-black ${c} leading-none`}>{v}</p>
                <p className="text-xs text-slate-500 mt-1 font-medium">{tx(l)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Who are you? Three plain steps for each kind of user */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="text-center space-y-2">
          <span className="text-xs uppercase tracking-wider font-bold text-sky-600">{tx("Getting started")}</span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900">{tx("Pick what fits you")}</h2>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {[
            {
              who: "I want to send goods",
              tag: "Shipper",
              href: "/shipper",
              cta: t.postShipment,
              grad: "from-sky-500 to-blue-600",
              ring: "hover:border-sky-400",
              text: "text-sky-600",
              Icon: Package,
              steps: [
                { t: "Post your load", d: "What it is, how heavy, from where to where." },
                { t: "Pick a truck", d: "See trucks going your way and your price." },
                { t: "Track it", d: "Watch it on the map, then download the invoice." },
              ],
            },
            {
              who: "I own a truck",
              tag: "Transporter",
              href: "/transporter",
              cta: t.listTruck,
              grad: "from-indigo-500 to-violet-600",
              ring: "hover:border-indigo-400",
              text: "text-indigo-600",
              Icon: Truck,
              steps: [
                { t: "List your truck", d: "Your route, date and how much it can carry." },
                { t: "Fill it up", d: "Shippers book space. Lock it when you're full." },
                { t: "Deliver", d: "Drive the route. The receiver gives you an OTP." },
              ],
            },
          ].map((card) => (
            <div key={card.who} className={`group relative overflow-hidden bg-white rounded-2xl border border-slate-200 ${card.ring} p-6 shadow-sm hover:shadow-xl transition duration-300 flex flex-col`}>
              <div aria-hidden className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${card.grad}`} />
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${card.grad} text-white flex items-center justify-center shadow-md group-hover:scale-110 transition`}>
                  <card.Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${card.text}`}>{tx(card.tag)}</p>
                  <h3 className="text-lg font-black text-slate-900">{tx(card.who)}</h3>
                </div>
              </div>

              <ol className="mt-5 space-y-4 flex-1">
                {card.steps.map((st, i) => (
                  <li key={st.t} className="flex gap-3">
                    <span className={`shrink-0 w-7 h-7 rounded-full bg-gradient-to-br ${card.grad} text-white text-xs font-black flex items-center justify-center`}>{i + 1}</span>
                    <div>
                      <p className="font-bold text-slate-900 text-sm">{tx(st.t)}</p>
                      <p className="text-xs text-slate-500">{tx(st.d)}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <Link href={card.href}
                className={`mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r ${card.grad} text-white font-bold py-3 text-sm shadow-md hover:opacity-95 transition`}>
                {card.cta} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>

        <p className="text-center text-xs text-slate-500">
          {tx("Running the platform?")}{" "}
          <Link href="/admin" className="font-bold text-emerald-600 hover:underline inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> {tx("Open the admin desk")}
          </Link>
          {" "}{tx("· Just looking?")}{" "}
          <Link href="/login" className="font-bold text-sky-600 hover:underline">{tx("Try a demo account")}</Link>
        </p>
      </section>

      {/* Savings calculator */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl shadow-slate-900/10 overflow-hidden grid md:grid-cols-12">
          <div className="p-8 md:col-span-6 space-y-6">
            <div>
              <span className="text-xs uppercase tracking-wider font-bold text-sky-600 bg-sky-50 px-2.5 py-1 rounded-md">
                {tx("Try it")}
              </span>
              <h2 className="text-2xl font-bold text-slate-900 mt-2">{tx("How much would you save?")}</h2>
              <p className="text-xs text-slate-500 mt-1">{tx("Move the sliders.")}</p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span>{tx("Your load")}</span>
                  <span className="text-sky-600 font-bold">{weight} {tx("kg")}</span>
                </div>
                <input
                  type="range"
                  min="200"
                  max="3500"
                  step="100"
                  value={weight}
                  onChange={(e) => setWeight(Number(e.target.value))}
                  className="w-full accent-sky-600"
                  aria-label={tx("Your load in kg")}
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span>{tx("Distance")}</span>
                  <span className="text-sky-600 font-bold">{distance} {tx("km")}</span>
                </div>
                <input
                  type="range"
                  min="50"
                  max="1200"
                  step="25"
                  value={distance}
                  onChange={(e) => setDistance(Number(e.target.value))}
                  className="w-full accent-sky-600"
                  aria-label={tx("Distance in km")}
                />
              </div>
            </div>

            {/* How much of the 4-ton truck this shipment takes */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                <span className="flex items-center gap-1"><Truck className="w-3.5 h-3.5 text-sky-600" /> {tx("Your space in a 4-ton truck")}</span>
                <span className="text-sky-600">{sharePct}%</span>
              </div>
              <div className="relative h-9 w-full rounded-xl bg-slate-100 border border-slate-200 overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-500 to-sky-400 transition-[width] duration-500 ease-out"
                  style={{ width: `${(weight / 4000) * 100}%` }}
                />
                <div className="absolute inset-0 flex items-center justify-between px-3 text-[11px] font-bold">
                  <span className="text-white drop-shadow-sm">{tx("You")}</span>
                  <span className="text-slate-500">{tx("Other shippers")}</span>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">{tx("Your price = trip cost × your share of the truck.")}</p>
            </div>
          </div>

          <div className="relative bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 text-white p-8 md:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700">
                  <p className="text-xs text-slate-400">{tx("Whole truck alone")}</p>
                  <p className="text-xl font-bold text-red-400 line-through mt-1 tabular-nums">₹{fullTruckCost.toLocaleString("en-IN")}</p>
                </div>
                <div className="bg-sky-950/60 p-4 rounded-xl border border-sky-600/40">
                  <p className="text-xs text-sky-300">{tx("You pay with PoolShip")}</p>
                  <p className="text-2xl font-black text-emerald-400 mt-1 tabular-nums">₹{pooledShare.toLocaleString("en-IN")}</p>
                </div>
              </div>

              <div className="bg-slate-800/50 p-4 rounded-xl border border-slate-700 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-300 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-400" /> {tx("You save")}
                  </span>
                  <span className="font-bold text-emerald-400 tabular-nums">₹{savings.toLocaleString("en-IN")} ({Math.round((savings / fullTruckCost) * 100)}%)</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-300 flex items-center gap-1.5">
                    <Leaf className="w-4 h-4 text-emerald-400" /> {tx("CO₂ avoided")}
                  </span>
                  <span className="font-bold text-emerald-400 tabular-nums">{co2AvoidedKg} {tx("kg")}</span>
                </div>
              </div>
            </div>

            <Link
              href="/shipper"
              className="w-full text-center bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 font-bold py-3 rounded-xl transition text-sm shadow-lg shadow-emerald-500/20"
            >
              {tx("Send my goods →")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
