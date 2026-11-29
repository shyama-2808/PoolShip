"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, Loader2 } from "lucide-react";
import { useStore } from "@/lib/useStore";
import type { User } from "@/lib/types";

import { useTx } from "@/lib/i18n";
const LABEL: Record<User["role"], string> = { SHIPPER: "shippers", TRANSPORTER: "transporters", ADMIN: "admins" };

/**
 * Shows the page only to logged-in users with one of `roles` (admins may open every page).
 * The backend checks the same rules on every call; this just gives a friendly screen.
 */
export default function RequireRole({ roles, children }: { roles: User["role"][]; children: React.ReactNode }) {
  const tx = useTx();
  const store = useStore();
  const pathname = usePathname();
  const user = store.getCurrentUser();
  // Render the same "connecting" screen on the server and the first client paint (no hydration mismatch)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted || !store.ready) {
    return (
      <div className="max-w-md mx-auto py-24 text-center text-slate-500 text-sm flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> {tx("Connecting to PoolShip...")}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto my-16 bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
        <Lock className="w-8 h-8 text-sky-600 mx-auto" />
        <h1 className="text-lg font-bold text-slate-900">{tx("Please log in")}</h1>
        <p className="text-sm text-slate-500">{tx("This page is for")} {roles.map((r) => LABEL[r]).join(" and ")}.</p>
        <Link href={`/login?next=${encodeURIComponent(pathname)}`}
          className="inline-block bg-sky-600 hover:bg-sky-700 text-white font-bold px-5 py-2 rounded-xl text-sm">
          {tx("Log in")}
        </Link>
      </div>
    );
  }

  if (user.role !== "ADMIN" && !roles.includes(user.role)) {
    return (
      <div className="max-w-md mx-auto my-16 bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
        <Lock className="w-8 h-8 text-amber-600 mx-auto" />
        <h1 className="text-lg font-bold text-slate-900">{tx("Not available for your account")}</h1>
        <p className="text-sm text-slate-500">
          {tx("This page is for")} {roles.map((r) => LABEL[r]).join(" and ")}{tx(". You are logged in as a")} {user.role.toLowerCase()}.
        </p>
        <Link href="/login" className="inline-block text-sky-600 font-bold text-sm hover:underline">{tx("Switch account")}</Link>
      </div>
    );
  }

  return <>{children}</>;
}
