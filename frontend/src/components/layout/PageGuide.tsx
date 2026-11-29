"use client";

import { useEffect, useState } from "react";
import { HelpCircle, X } from "lucide-react";

import { useTx } from "@/lib/i18n";
type Step = { title: string; text: string };

const ACCENTS = {
  sky: { num: "from-sky-500 to-blue-600", text: "text-sky-700", bg: "bg-sky-50/70 border-sky-100" },
  indigo: { num: "from-indigo-500 to-violet-600", text: "text-indigo-700", bg: "bg-indigo-50/70 border-indigo-100" },
  emerald: { num: "from-emerald-500 to-teal-600", text: "text-emerald-700", bg: "bg-emerald-50/70 border-emerald-100" },
  amber: { num: "from-amber-400 to-orange-500", text: "text-amber-700", bg: "bg-amber-50/70 border-amber-100" },
  purple: { num: "from-purple-500 to-indigo-600", text: "text-purple-700", bg: "bg-purple-50/70 border-purple-100" },
};

/**
 * A short "how this page works" strip: three numbered steps, one line each.
 * People can hide it; the choice is remembered per page in this browser.
 */
export default function PageGuide({ id, steps, accent = "sky" }: { id: string; steps: Step[]; accent?: keyof typeof ACCENTS }) {
  const tx = useTx();
  const key = `poolship_guide_hidden_${id}`;
  const [hidden, setHidden] = useState(false);
  const [mounted, setMounted] = useState(false);
  const a = ACCENTS[accent];

  useEffect(() => {
    setHidden(localStorage.getItem(key) === "1");
    setMounted(true);
  }, [key]);

  const toggle = (h: boolean) => {
    setHidden(h);
    if (h) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  };

  if (!mounted) return <div className="h-0" />;

  if (hidden) {
    return (
      <button onClick={() => toggle(false)} className={`inline-flex items-center gap-1.5 text-xs font-bold ${a.text} hover:underline`}>
        <HelpCircle className="w-3.5 h-3.5" /> {tx("How does this page work?")}
      </button>
    );
  }

  return (
    <div className={`relative rounded-2xl border ${a.bg} p-4 pr-10`}>
      <button onClick={() => toggle(true)} className="absolute top-2.5 right-2.5 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/70"
        aria-label={tx("Hide these tips")} title={tx("Hide tips")}>
        <X className="w-4 h-4" />
      </button>
      <p className={`text-[11px] font-bold uppercase tracking-wider ${a.text} mb-3 flex items-center gap-1.5`}>
        <HelpCircle className="w-3.5 h-3.5" /> {tx("How this page works")}
      </p>
      <ol className="grid sm:grid-cols-3 gap-3">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-2.5">
            <span className={`shrink-0 w-6 h-6 rounded-full bg-gradient-to-br ${a.num} text-white text-[11px] font-black flex items-center justify-center`}>{i + 1}</span>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-tight">{tx(s.title)}</p>
              <p className="text-xs text-slate-500">{tx(s.text)}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
