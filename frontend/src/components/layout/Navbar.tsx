"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Truck,
  ShieldCheck,
  UserCheck,
  Activity,
  Leaf,
  Bell,
  Globe,
  RotateCcw,
  CheckCircle2,
  ChevronDown,
  User as UserIcon,
  MessageSquare,
  Cpu,
  Menu,
  X,
  LogOut,
  WifiOff
} from "lucide-react";
import { store, User, NotificationItem } from "@/lib/store";

const when = (ts: string) => {
  const d = new Date(ts);
  return isNaN(d.getTime()) ? ts : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
import { translations, Locale } from "@/locales/translations";

import { useTx } from "@/lib/i18n";
export default function Navbar() {
  const tx = useTx();
  const pathname = usePathname();
  const router = useRouter();
  const [mode, setMode] = useState<string>("checking");
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [lang, setLang] = useState<Locale>("en");
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  useEffect(() => {
    const update = () => {
      setCurrentUser(store.getCurrentUser());
      setNotifications(store.getNotifications());
      setLang(store.getLanguage());
      setMode(store.mode);
    };
    update();
    const unsubscribe = store.subscribe(update);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    setShowMobileMenu(false);
    setShowUserDropdown(false);
    setShowNotifDropdown(false);
  }, [pathname]);

  const t = translations[lang] || translations.en;

  const handleLogout = () => {
    store.logout();
    setShowUserDropdown(false);
    router.push("/login");
  };

  const handleSwitchLang = (newLang: Locale) => {
    store.setLanguage(newLang);
    setLang(newLang);
  };

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-slate-200 shadow-xs w-full max-w-full">
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 xl:gap-4">
        {/* Logo */}
        <Link href="/" className="group flex items-center gap-2 shrink-0">
          <div className="bg-gradient-to-br from-sky-500 to-blue-700 text-white p-1.5 rounded-lg font-bold flex items-center justify-center shadow-md shadow-sky-600/30 transition group-hover:rotate-[-6deg] group-hover:scale-105">
            <Truck className="w-5 h-5" />
          </div>
          <span className="text-lg xl:text-xl font-black tracking-tight text-slate-900 whitespace-nowrap">
            {tx("Pool")}<span className="text-sky-600">{tx("Ship")}</span>
          </span>
          <span className="hidden 2xl:inline-flex text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-semibold px-2 py-0.5 rounded-full items-center gap-1 whitespace-nowrap">
            <Leaf className="w-3 h-3 text-emerald-600 shrink-0" /> {t.greenPtl}
          </span>
        </Link>

        {/* Primary Desktop Navigation Links */}
        <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1.5 text-xs xl:text-sm font-medium text-slate-600 shrink-0">
          <Link
            href="/shipper"
            className={`inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap transition shrink-0 ${
              pathname.startsWith("/shipper")
                ? "text-sky-700 bg-sky-50 font-semibold"
                : "hover:text-sky-600 hover:bg-slate-100/80"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-sky-500 shrink-0" />
            <span>{t.shipperPortal}</span>
          </Link>

          <Link
            href="/transporter"
            className={`inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap transition shrink-0 ${
              pathname.startsWith("/transporter")
                ? "text-indigo-700 bg-indigo-50 font-semibold"
                : "hover:text-indigo-600 hover:bg-slate-100/80"
            }`}
          >
            <Truck className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-indigo-500 shrink-0" />
            <span>{t.transporterHub}</span>
          </Link>

          <Link
            href="/admin"
            className={`inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap transition shrink-0 ${
              pathname.startsWith("/admin")
                ? "text-emerald-700 bg-emerald-50 font-semibold"
                : "hover:text-emerald-600 hover:bg-slate-100/80"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-emerald-600 shrink-0" />
            <span>{t.adminConsole}</span>
          </Link>

          <Link
            href="/tracking"
            className={`inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap transition shrink-0 ${
              pathname.startsWith("/tracking")
                ? "text-amber-700 bg-amber-50 font-semibold"
                : "hover:text-amber-600 hover:bg-slate-100/80"
            }`}
          >
            <Activity className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-amber-500 shrink-0" />
            <span>{t.liveTracking}</span>
          </Link>

          <Link
            href="/carbon-savings"
            className={`inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap transition shrink-0 ${
              pathname === "/carbon-savings"
                ? "text-teal-700 bg-teal-50 font-semibold"
                : "hover:text-teal-600 hover:bg-slate-100/80"
            }`}
          >
            <Leaf className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-teal-600 shrink-0" />
            <span>{t.carbonDashboard}</span>
          </Link>

          <Link
            href="/engine"
            className={`inline-flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg whitespace-nowrap transition shrink-0 ${
              pathname === "/engine"
                ? "text-purple-700 bg-purple-50 font-semibold"
                : "hover:text-purple-600 hover:bg-slate-100/80"
            }`}
          >
            <Cpu className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-purple-600 shrink-0" />
            <span>{t.smartEngine}</span>
          </Link>
        </nav>

        {/* Right Tools: Language, Persona Switcher, Notifications, Reset, Mobile Hamburger */}
        <div className="flex items-center gap-1.5 xl:gap-2.5 shrink-0">
          {/* Language Switcher */}
          <div className="relative">
            <button
              onClick={() => handleSwitchLang(lang === "en" ? "hi" : lang === "hi" ? "kn" : "en")}
              className="flex items-center gap-1 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-1.5 rounded-lg transition whitespace-nowrap shrink-0"
              title={tx("Switch language: English / Hindi / Kannada")}
            >
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <span>{lang.toUpperCase()}</span>
            </button>
          </div>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => setShowNotifDropdown(!showNotifDropdown)}
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 relative transition shrink-0"
              title={t.notifications}
            >
              <Bell className="w-4 h-4" />
              {notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
              )}
            </button>

            {showNotifDropdown && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-50 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                    <MessageSquare className="w-3.5 h-3.5 text-sky-600" /> {t.notifications}
                  </span>
                  <span className="text-[11px] text-slate-400">{notifications.length} {tx("recent")}</span>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-2 divide-y divide-slate-50">
                  {notifications.slice(0, 6).map((n) => (
                    <div key={n.id} className="pt-2 text-xs space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">{n.title}</span>
                        <span className="text-[10px] text-slate-400">{when(n.timestamp)}</span>
                      </div>
                      <p className="text-slate-600 text-[11px] leading-tight">{n.message}</p>
                      <span className="inline-block text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                        {n.channel}{n.delivery_status === "LOGGED" ? tx(" · in-app (no SMS provider set up)") : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Account menu */}
          {!currentUser ? (
            <Link
              href="/login"
              className="flex items-center gap-1.5 text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white px-3 py-1.5 rounded-lg transition whitespace-nowrap shrink-0"
            >
              <UserIcon className="w-3.5 h-3.5" /> {t.logIn}
            </Link>
          ) : (
            <div className="relative">
              <button
                onClick={() => setShowUserDropdown(!showUserDropdown)}
                className="flex items-center gap-1.5 text-xs font-semibold bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 px-2.5 xl:px-3 py-1.5 rounded-lg transition whitespace-nowrap shrink-0"
              >
                <UserIcon className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span className="max-w-[85px] xl:max-w-[140px] truncate">
                  {currentUser.full_name.split(" ")[0]}
                  <span className="hidden xl:inline"> ({currentUser.role})</span>
                </span>
                <ChevronDown className="w-3 h-3 text-sky-500 shrink-0" />
              </button>

              {showUserDropdown && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-3 z-50 space-y-2 text-xs">
                  <div className="border-b border-slate-100 pb-2">
                    <p className="font-bold text-slate-900">{currentUser.full_name}</p>
                    <p className="text-slate-500">{currentUser.company_name || currentUser.role} · {currentUser.email}</p>
                    {currentUser.is_verified ? (
                      <span className="inline-flex items-center gap-1 mt-1 text-emerald-700 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> {tx("Verified")}</span>
                    ) : (
                      <span className="inline-block mt-1 text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-bold">{tx("Not verified yet")}</span>
                    )}
                  </div>
                  <Link href="/profile" onClick={() => setShowUserDropdown(false)}
                    className="font-bold text-sky-600 hover:underline flex items-center gap-1">
                    <UserIcon className="w-3.5 h-3.5" /> {tx("Profile, KYC & Reviews")}
                  </Link>
                  <button onClick={handleLogout} className="text-slate-600 hover:text-red-600 font-semibold flex items-center gap-1">
                    <LogOut className="w-3.5 h-3.5" /> {t.logOut}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Mobile Hamburger Toggle (< lg) */}
          <button
            onClick={() => setShowMobileMenu(!showMobileMenu)}
            className="lg:hidden p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition shrink-0"
            aria-label={tx("Toggle navigation menu")}
          >
            {showMobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {showMobileMenu && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1 shadow-lg">
          <Link
            href="/shipper"
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
              pathname.startsWith("/shipper")
                ? "text-sky-700 bg-sky-50 font-bold"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <UserCheck className="w-4 h-4 text-sky-500" />
            <span>{t.shipperPortal}</span>
          </Link>

          <Link
            href="/transporter"
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
              pathname.startsWith("/transporter")
                ? "text-indigo-700 bg-indigo-50 font-bold"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Truck className="w-4 h-4 text-indigo-500" />
            <span>{t.transporterHub}</span>
          </Link>

          <Link
            href="/admin"
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
              pathname.startsWith("/admin")
                ? "text-emerald-700 bg-emerald-50 font-bold"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>{t.adminConsole}</span>
          </Link>

          <Link
            href="/tracking"
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
              pathname.startsWith("/tracking")
                ? "text-amber-700 bg-amber-50 font-bold"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Activity className="w-4 h-4 text-amber-500" />
            <span>{t.liveTracking}</span>
          </Link>

          <Link
            href="/carbon-savings"
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
              pathname === "/carbon-savings"
                ? "text-teal-700 bg-teal-50 font-bold"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Leaf className="w-4 h-4 text-teal-600" />
            <span>{t.carbonDashboard}</span>
          </Link>

          <Link
            href="/engine"
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
              pathname === "/engine"
                ? "text-purple-700 bg-purple-50 font-bold"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Cpu className="w-4 h-4 text-purple-600" />
            <span>{t.smartEngine}</span>
          </Link>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs px-1">
            <Link
              href="/profile"
              className="text-sky-600 hover:underline font-bold flex items-center gap-1.5"
            >
              <UserIcon className="w-4 h-4" /> {tx("My Profile & Reputation")}
            </Link>
            {currentUser ? (
              <button onClick={handleLogout} className="text-slate-600 hover:text-slate-900 font-semibold">{tx("Log out")}</button>
            ) : (
              <Link href="/login" className="text-slate-600 hover:text-slate-900 font-semibold">{tx("Log in / Register →")}</Link>
            )}
          </div>
        </div>
      )}
      {mode === "offline" && (
        <div className="bg-amber-100 border-t border-amber-200 text-amber-900 text-[11px] text-center py-1 flex items-center justify-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5" /> {t.offlineMode}
        </div>
      )}
    </header>
  );
}