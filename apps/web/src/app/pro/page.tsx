"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Gamepad2,
  Globe2,
  Lock,
  LogIn,
  Mail,
  MessageCircle,
  Phone,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { LoginModal } from "@/components/LoginModal";
import { useProAccess } from "@/hooks/useProAccess";
import { PRO_CONTACT } from "@/lib/demoConfig";
import { useAtlasStore } from "@/store/useAtlasStore";

const FEATURE_REASONS: Record<string, { title: string; desc: string }> = {
  timeline: {
    title: "Barcha tarixiy davrlar Pro versiyada ochiq",
    desc: "Bepul (Demo) rejimda faqat 1300–1750-yillar (Amir Temur va o'rta asrlar) ko'rsatiladi. Mil. avv. 3400-yildan 2026-yilgacha bo'lgan barcha 10 ta epoxani ko'rish uchun Pro hisob kerak.",
  },
  globe: {
    title: "Barcha davrlarda 3D Globus Pro versiyada ochiq",
    desc: "Bepul rejimda 3D Globus faqat 1402-yil holatida ishlaydi. Istalgan tarixiy yil va epoxani 3D globusda aylantirish uchun Pro hisob kerak.",
  },
  layers: {
    title: "Tahliliy qatlamlar Pro versiyada ochiq",
    desc: "Bepul rejimda faqat «Siyosat va Sulolalar» qatlami ko'rinadi. 180+ Harbiy yurish va janglar, 15+ Savdo yo'llari, Demografiya/YaIM nuqtalari va Din-Tillar areallari Pro versiyada ishlaydi.",
  },
  compare: {
    title: "Taqqoslash vositalari Pro versiyada ishlaydi",
    desc: "Ikki davrni Yonma-yon (Split), Pardali (Swipe) va Hududiy o'zgarish (Spatial Diff) rejimlarida solishtirish Pro foydalanuvchilar uchun ochiq.",
  },
  workspace: {
    title: "Saqlash, Eslatma va Eksport — Pro funksiyalari",
    desc: "Xaritaning istalgan holatini xatcho'plarga saqlash, koordinatalarga ilmiy eslatma qo'shish va GeoJSON/PNG eksport qilish uchun tizimga kiring.",
  },
  quiz_regions: {
    title: "Barcha 9 ta hudud Pro versiyada ochiq",
    desc: "Bepul rejimda 1v1 Duel uchun O'zbekiston va Yevropa hududlari ochiq. Dunyo, Osiyo, Afrika, Amerika, Okeaniya va Tarixiy davrlar bo'yicha viktorinalar Pro versiyada mavjud.",
  },
  quiz_duel: {
    title: "To'liq 1v1 Duel savollar to'plami — Pro versiyada",
    desc: "Bepul rejimda har bir o'yinda 5 ta savol beriladi. 10, 15, 20 yoki barcha hududlar bo'yicha o'ynash va rekordlarni saqlash Pro versiyada ishlaydi.",
  },
  kahoot: {
    title: "Jonli sinf Kahoot o'yini Pro versiyada ochiq",
    desc: "PIN-kod va QR-kod orqali butun sinf telefonlaridan bir vaqtda qatnashadigan real-time viktorina, jonli reyting va Podium Pro versiyada ishlaydi.",
  },
  assignments: {
    title: "Uyga vazifa topshiriqlari (Link) — Pro funksiyasi",
    desc: "O'quvchilarga havola berib mustaqil topshiriq yig'ish, O'quvchilar va Savollar kesimida tahlil hamda CSV eksport Pro versiyada ochiq.",
  },
};

const COMPARISON_ROWS: {
  feature: string;
  free: string;
  pro: string;
  freeAvailable: boolean;
}[] = [
  {
    feature: "Tarixiy xarita va vaqt oralig'i",
    free: "1300 – 1750-yillar (2 epoxa)",
    pro: "Mil. avv. 3400 – 2026 (barcha 10 epoxa)",
    freeAvailable: true,
  },
  {
    feature: "3D Globus ko'rinishi",
    free: "Faqat 1402-yil holatida",
    pro: "Barcha davrlarda cheklovsiz 3D Globus",
    freeAvailable: true,
  },
  {
    feature: "Tahliliy qatlamlar",
    free: "Faqat Siyosat va Sulolalar",
    pro: "180+ jang/yurish, Savdo yo'llari, Demografiya, Din va Tillar",
    freeAvailable: true,
  },
  {
    feature: "Davlat ma'lumotlari va Hukmdorlar",
    free: "To'liq ochiq",
    pro: "To'liq ochiq",
    freeAvailable: true,
  },
  {
    feature: "Taqqoslash (Yonma-yon, Swipe, Diff)",
    free: "Qulflangan",
    pro: "Cheklovsiz (Split + Swipe + Spatial Diff)",
    freeAvailable: false,
  },
  {
    feature: "Ish maydoni (Bookmark, Eslatma, Export)",
    free: "Qulflangan",
    pro: "Saqlash, eslatma va eksport",
    freeAvailable: false,
  },
  {
    feature: "1v1 Smartboard Duel",
    free: "O'zbekiston & Yevropa (5 ta savol)",
    pro: "Barcha 9 hudud, barcha savollar, rekordlar",
    freeAvailable: true,
  },
  {
    feature: "Jonli Kahoot (PIN/QR, Podium, Musiqa)",
    free: "Qulflangan",
    pro: "Cheksiz sinf xonalari yaratish",
    freeAvailable: false,
  },
  {
    feature: "Topshiriqlar (Link, Pauza, Tahlil, CSV)",
    free: "Qulflangan",
    pro: "O'quvchilar va Savollar kesimida tahlil",
    freeAvailable: false,
  },
];

function ProPageContent() {
  const searchParams = useSearchParams();
  const featureKey = searchParams.get("feature") || "";
  const reason = FEATURE_REASONS[featureKey] || null;

  const { token, user } = useAtlasStore();
  const { proAccess, freeProActive, countdown } = useProAccess();
  const [loginOpen, setLoginOpen] = useState(false);

  const isLoggedIn = Boolean(token && user);
  const liveContact = {
    telegramHandle: proAccess?.contact?.telegram_handle || PRO_CONTACT.telegramHandle,
    telegramUrl: proAccess?.contact?.telegram_url || PRO_CONTACT.telegramUrl,
    phone: proAccess?.contact?.phone || PRO_CONTACT.phone,
    email: proAccess?.contact?.email || PRO_CONTACT.email,
    channelHandle: proAccess?.contact?.channel_handle || PRO_CONTACT.channelHandle,
    channelUrl: proAccess?.contact?.channel_url || PRO_CONTACT.channelUrl,
  };
  const pad2 = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, "0");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur px-5 sm:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            href="/"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-200 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Tarixiy xarita</span>
          </Link>
          <Link
            href="/quiz"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-indigo-300 transition"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>Viktorina</span>
          </Link>
        </div>

        <div className="flex items-center gap-2.5">
          {isLoggedIn && user ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{user.full_name} ({user.role})</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-lg shadow-blue-600/20 transition"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Tizimga kirish</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-8">
        {/* Active 3-Day Free Pro Countdown Banner */}
        {freeProActive && (
          <section className="rounded-3xl bg-gradient-to-br from-emerald-950/90 via-slate-900 to-indigo-950/80 border-2 border-emerald-500/50 p-6 sm:p-8 shadow-2xl shadow-emerald-500/10 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-black">
                  <Clock className="w-3.5 h-3.5" />
                  <span>OCHIQ SINOV MUDDATI FAOL</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {proAccess?.promo_title_uz || "3 kunlik bepul Pro kirish ochiq!"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Hozirda barcha foydalanuvchilar uchun barcha 10 ta tarixiy epoxa, 3D Globus,
                  tahliliy qatlamlar, 1v1 Duel, Jonli Kahoot va Uyga vazifa topshiriqlari
                  ro&apos;yxatdan o&apos;tmasdan bepul ishlamoqda.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-2.5 sm:gap-3 shrink-0">
                {[
                  { val: pad2(countdown.days), label: "Kun" },
                  { val: pad2(countdown.hours), label: "Soat" },
                  { val: pad2(countdown.minutes), label: "Daqiqa" },
                  { val: pad2(countdown.seconds), label: "Soniya" },
                ].map((box) => (
                  <div
                    key={box.label}
                    className="min-w-[68px] sm:min-w-[78px] rounded-2xl bg-slate-950/90 border border-emerald-500/40 px-3 py-3 text-center"
                  >
                    <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-300">
                      {box.val}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider font-bold text-slate-400 mt-0.5">
                      {box.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/"
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition shadow-lg shadow-emerald-500/20"
              >
                Xaritani ochish →
              </Link>
              <Link
                href="/quiz"
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition"
              >
                Viktorina va Kahoot →
              </Link>
            </div>
          </section>
        )}

        {/* Redirect Notice Banner */}
        {reason && !freeProActive && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/40 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2 text-amber-300 font-black text-sm">
                <Crown className="w-4 h-4 shrink-0" />
                <span>{reason.title}</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{reason.desc}</p>
            </div>
            {!isLoggedIn && (
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="shrink-0 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs transition"
              >
                Hisobim bor — Kirish
              </button>
            )}
          </div>
        )}

        {/* Hero */}
        <section className="text-center max-w-3xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>ChronoAtlas — Bepul va Pro imkoniyatlari</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            Darslar va ilmiy tadqiqot uchun to&apos;liq tarixiy platforma
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Ro&apos;yxatdan o&apos;tmasdan bepul demo rejimda sinab ko&apos;ring yoki Pro obuna orqali barcha 5 000 yillik xaritalar, Jonli Kahoot va Topshiriq tahlillarini oching.
          </p>
        </section>

        {/* Side-by-Side Cards */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {/* Free Tier Card */}
          <div className="rounded-3xl bg-slate-900/80 border border-slate-800 p-6 sm:p-7 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="px-3 py-1 rounded-full bg-slate-800 text-slate-300 text-xs font-bold">
                  BEPUL (DEMO)
                </span>
                <Globe2 className="w-6 h-6 text-slate-400" />
              </div>
              <div>
                <h2 className="text-2xl font-black text-white">Sinov ko&apos;rinishi</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Ro&apos;yxatdan o&apos;tmasdan darhol xarita va viktorinani tekshirish uchun.
                </p>
              </div>
              <div className="text-3xl font-black text-white">
                0 so&apos;m <span className="text-xs font-semibold text-slate-400">/ cheksiz</span>
              </div>
              <ul className="space-y-2.5 text-xs text-slate-300 pt-2">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>Tarixiy xarita: <strong>1300 – 1750-yillar</strong> (Amir Temur va o&apos;rta asrlar)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>2D Xarita + <strong>3D Globus (faqat 1402-yil)</strong>, faqat Siyosat va Sulolalar</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>1v1 Duel: <strong>O&apos;zbekiston</strong> va <strong>Yevropa</strong> (5 ta savol)</span>
                </li>
                <li className="flex items-start gap-2 text-slate-500">
                  <X className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
                  <span>Jonli Kahoot, Topshiriqlar (Link) va Taqqoslash yopiq</span>
                </li>
              </ul>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <Link
                href="/"
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-center text-xs font-bold text-white transition"
              >
                Xaritani ochish
              </Link>
              <Link
                href="/quiz"
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-center text-xs font-bold text-indigo-300 transition"
              >
                1v1 Sinab ko&apos;rish
              </Link>
            </div>
          </div>

          {/* Pro Tier Card */}
          <div className="rounded-3xl bg-gradient-to-br from-indigo-950/90 via-slate-900 to-emerald-950/60 border-2 border-indigo-500/70 p-6 sm:p-7 flex flex-col justify-between space-y-6 shadow-2xl shadow-indigo-500/10">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-black">
                  <Crown className="w-3.5 h-3.5" />
                  PRO VERSIYA
                </span>
                <span className="text-[11px] text-emerald-300 font-bold">
                  O&apos;qituvchi & Tadqiqotchi
                </span>
              </div>
              <div>
                <h2 className="text-2xl font-black text-white">To&apos;liq Cheksiz Kirish</h2>
                <p className="text-xs text-slate-300 mt-1">
                  Maktab darslari, olimpiada tayyorgarligi va ilmiy tadqiqotlar uchun barcha vositalar.
                </p>
              </div>
              <div className="text-2xl font-black text-amber-300">
                Shaxsiy &amp; Maktab obunasi
                <span className="block text-xs font-medium text-slate-300 mt-0.5">
                  Hisob ochish uchun quyidagi kontaktlar orqali bog&apos;laning
                </span>
              </div>
              <ul className="space-y-2.5 text-xs text-slate-200 pt-2">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span><strong>Mil. avv. 3400 – 2026</strong> barcha 10 ta tarixiy epoxa + Play animatsiya</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span><strong>180+ harbiy jang/yurish</strong>, Savdo yo&apos;llari, Demografiya va Din/Tillar</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>Barcha davrlarda cheklovsiz <strong>3D Globus</strong> + Taqqoslash (Swipe/Diff)</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>Barcha <strong>9 ta hududda</strong> 1v1 Duel + rekordlar saqlanishi</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span><strong>Jonli Kahoot</strong> (PIN/QR, Podium, musiqa) va <strong>Topshiriqlar</strong> (Savollar/O&apos;quvchilar tahlili + CSV)</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-2">
              {freeProActive ? (
                <Link
                  href="/"
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-center text-xs font-black text-white shadow-lg shadow-emerald-600/20 transition flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Hozir bepul foydalanish</span>
                </Link>
              ) : (
                <a
                  href={liveContact.telegramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-center text-xs font-black text-white shadow-lg shadow-emerald-600/20 transition flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Telegram orqali ulanish</span>
                </a>
              )}
              {!isLoggedIn && (
                <button
                  type="button"
                  onClick={() => setLoginOpen(true)}
                  className="py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white transition"
                >
                  Tizimga kirish
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Full Feature Matrix */}
        <section className="rounded-3xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xl">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-base font-black text-white">
              Batafsil funksiyalar taqqoslanmasi
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-5 font-bold">Imkoniyat</th>
                  <th className="py-3 px-5 font-bold">Bepul (Demo)</th>
                  <th className="py-3 px-5 font-bold text-amber-300">Pro Versiya</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-950/50">
                    <td className="py-3.5 px-5 font-bold text-white">{row.feature}</td>
                    <td className="py-3.5 px-5">
                      <span
                        className={`inline-flex items-center gap-1.5 ${
                          row.freeAvailable ? "text-slate-200" : "text-slate-500"
                        }`}
                      >
                        {row.freeAvailable ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <X className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        )}
                        <span>{row.free}</span>
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-emerald-300 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{row.pro}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Contact Section: Hidden until 3-day free Pro countdown ends */}
        {freeProActive ? (
          <section className="rounded-3xl bg-slate-900/70 border border-slate-800 p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-300 shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">
                  Pro obuna va bog&apos;lanish ma&apos;lumotlari
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Bog&apos;lanish va Pro obuna ma&apos;lumotlari 3 kunlik bepul sinov muddati
                  tugagach ({countdown.long} qoldi) shu yerda avtomatik ko&apos;rinadi.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-white">
                  Pro hisob olish va bog&apos;lanish
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  O&apos;qituvchi, maktab yoki tadqiqotchi hisobini faollashtirish uchun murojaat qiling.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <a
                href={liveContact.telegramUrl}
                target="_blank"
                rel="noreferrer"
                className="p-4 rounded-2xl bg-slate-950 border border-slate-800 hover:border-sky-500/60 transition space-y-1.5"
              >
                <div className="flex items-center gap-2 text-sky-400 text-xs font-bold">
                  <Send className="w-4 h-4" />
                  <span>Telegram (Admin)</span>
                </div>
                <div className="text-sm font-black text-white">{liveContact.telegramHandle}</div>
                <div className="text-[11px] text-slate-400">Tezkor javob va ulash</div>
              </a>

              <a
                href={`tel:${liveContact.phone.replace(/\s+/g, "")}`}
                className="p-4 rounded-2xl bg-slate-950 border border-slate-800 hover:border-emerald-500/60 transition space-y-1.5"
              >
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                  <Phone className="w-4 h-4" />
                  <span>Telefon</span>
                </div>
                <div className="text-sm font-black text-white">{liveContact.phone}</div>
                <div className="text-[11px] text-slate-400">Dush–Shan, 09:00–19:00</div>
              </a>

              <a
                href={`mailto:${liveContact.email}`}
                className="p-4 rounded-2xl bg-slate-950 border border-slate-800 hover:border-indigo-500/60 transition space-y-1.5"
              >
                <div className="flex items-center gap-2 text-indigo-400 text-xs font-bold">
                  <Mail className="w-4 h-4" />
                  <span>Email</span>
                </div>
                <div className="text-sm font-black text-white truncate">{liveContact.email}</div>
                <div className="text-[11px] text-slate-400">Maktab va tashkilotlar uchun</div>
              </a>

              <a
                href={liveContact.channelUrl}
                target="_blank"
                rel="noreferrer"
                className="p-4 rounded-2xl bg-slate-950 border border-slate-800 hover:border-amber-500/60 transition space-y-1.5"
              >
                <div className="flex items-center gap-2 text-amber-400 text-xs font-bold">
                  <MessageCircle className="w-4 h-4" />
                  <span>Telegram kanal</span>
                </div>
                <div className="text-sm font-black text-white">{liveContact.channelHandle}</div>
                <div className="text-[11px] text-slate-400">Yangiliklar va darsliklar</div>
              </a>
            </div>
          </section>
        )}
      </main>

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}

export default function ProPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
          Yuklanmoqda...
        </div>
      }
    >
      <ProPageContent />
    </Suspense>
  );
}
