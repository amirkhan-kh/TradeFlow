"use client";

import { ArrowRight, Bot, ClipboardCheck, HandCoins, Route, TrendingUp, Warehouse } from "lucide-react";
import Image from "next/image";
import { Aurora } from "@/shared/ui/Aurora";
import type { SiteKey } from "./copy";
import { Accent } from "./Accent";
import { useCopy } from "./SiteCopy";

const AGENTS: [typeof Warehouse, SiteKey, SiteKey, SiteKey][] = [
  [Warehouse, "Ombor agenti", "Har bir tovarning kunlik sotuvini hisoblab, necha kunda tugashini aytadi va qancha buyurtma berishni tavsiya qiladi.", "Coca-Cola 1.5L — 3 kunlik zaxira. 101 dona buyurtma bering."],
  [HandCoins, "Moliya agenti", "Kredit limitidan oshgan mijozlarni topadi, undirish darajasini kuzatadi.", "Baraka Market limitdan 13.9 mln so'mga oshdi."],
  [ClipboardCheck, "Audit agenti", "Uzoq vaqt tekshirilmagan omborlarni va katta kamomadli auditlarni ko'rsatadi.", "Buxoro Ombori: hali audit o'tkazilmagan."],
  [TrendingUp, "Sotuv agenti", "Rejadan ortda qolgan agentlar va buyurtma bermay qo'ygan mijozlarni aniqlaydi, prognoz beradi.", "Keyingi oy prognozi: 458 mln so'm."],
  [Route, "Logistika agenti", "Kechikayotgan va muvaffaqiyatsiz yetkazishlarni darhol ko'rsatadi.", "3 ta yetkazish rejadan kechikmoqda."],
];

/** Five agents as a grid. The pinned horizontal rail needed `motion` and held the phone trace open. */
export function SmartAgents() {
  const t = useCopy();

  return (
    <section id="agentlar" className="relative scroll-mt-24 overflow-hidden bg-[#0f2031] py-24 text-white">
      <Aurora dark />
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <Image src="/landing/agent-ombor.webp" alt="" fill sizes="100vw" quality={50} className="object-cover opacity-30" />
      </div>
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <p className="glass-dark inline-flex w-fit items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold tracking-wide text-[#cfe3ef]">
          <Bot className="size-3.5" /> {t("SalesDoctor'dan bir qadam oldinda")}
        </p>
        <h2 className="mt-5 max-w-3xl text-4xl font-extrabold tracking-[-0.035em] text-balance sm:text-5xl sm:leading-[1.05]">
          <Accent text={t("5 ta aqlli agent biznesingizni {accent}")} accent={t("24/7 kuzatadi")} className="text-aurora-dark" />
        </h2>
        <p className="mt-5 max-w-2xl text-lg text-white/70">{t("Hisobot kutish shart emas. Agentlar har safar ma'lumotlarni tahlil qilib, aniq harakatni taklif qiladi.")}</p>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {AGENTS.map(([Icon, name, text, sample]) => (
            <article key={name} className="glass-dark flex flex-col rounded-[1.25rem] p-7 sm:p-8">
              <div className="flex items-center gap-3">
                <span className="grid size-12 place-items-center rounded-xl bg-gradient-to-br from-[#9cc3dc]/30 to-[#4f86ab]/10 text-[#d6e8f3] ring-1 ring-white/10">
                  <Icon className="size-5" />
                </span>
                <span className="ml-auto text-xs font-semibold text-brand-200">{t("faol")}</span>
              </div>
              <h3 className="mt-8 text-2xl font-bold tracking-tight">{t(name)}</h3>
              <p className="mt-3 text-sm leading-relaxed text-white/75">{t(text)}</p>
              <p className="mt-auto pt-8">
                <span className="block rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 font-mono text-xs leading-relaxed text-[#d6e8f3]">
                  <span className="text-[#a6d48a]">›</span> {t(sample)}
                </span>
              </p>
            </article>
          ))}
          <div className="flex flex-col justify-center rounded-[1.25rem] p-7 sm:p-8">
            <p className="text-3xl font-bold tracking-tight text-balance">{t("Agentlar tayyor. Navbat sizning ma'lumotlaringizda.")}</p>
            <a href="#demo" className="group mt-8 inline-flex w-fit items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#0f2031]">
              {t("Demo so'rash")} <ArrowRight className="size-4" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
