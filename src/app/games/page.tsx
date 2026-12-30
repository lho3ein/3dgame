"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { GameCard3D } from "@/components/GameCard3D";
import { GAME_CATEGORIES, GAMES_3D } from "@/lib/gamesCatalog";
import type { GameCategoryKey } from "@/lib/types";

export default function GamesCatalogPage() {
  const [query, setQuery] = useState("");
  const [activeCat, setActiveCat] = useState<"all" | GameCategoryKey>("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAMES_3D.filter((g) => {
      const catOk = activeCat === "all" || g.cats.includes(activeCat);
      if (!catOk) return false;
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.enName.toLowerCase().includes(q) ||
        g.desc.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q)
      );
    });
  }, [query, activeCat]);

  return (
    <div className="flex min-h-screen flex-col bg-[#080b12]">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="text-3xl font-black text-white">
              همه بازی‌های سه‌بعدی
            </h1>
            <p className="mt-1.5 text-sm text-[#9aa6c1]">
              روی هر بازی کلیک کنی، مستقیم در لابی کنسول سه‌بعدی آماده اجرا می‌شود.
            </p>
          </div>

          <label className="flex w-full items-center gap-2.5 rounded-2xl border border-[#222e47] bg-[#0f1522] px-4 py-2.5 md:w-80">
            <Search className="h-4 w-4 text-[#8b96b2]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجوی نام یا سبک بازی..."
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-[#6d7894]"
            />
          </label>
        </div>

        {/* Category Filter Pills */}
        <div className="mb-8 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveCat("all")}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
              activeCat === "all"
                ? "bg-[#22c55e] text-[#041b0c]"
                : "border border-[#1f2940] bg-[#0f1522] text-[#9aa6c1] hover:text-white"
            }`}
          >
            همه بازی‌ها ({GAMES_3D.length})
          </button>
          {GAME_CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setActiveCat(c.key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activeCat === c.key
                  ? "bg-[#22c55e] text-[#041b0c]"
                  : "border border-[#1f2940] bg-[#0f1522] text-[#9aa6c1] hover:text-white"
              }`}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-3xl border border-[#1f2940] bg-[#0f1522] py-16 text-center text-sm text-[#9aa6c1]">
            بازی سه‌بعدی با این عبارت پیدا نشد.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {filtered.map((g) => (
              <GameCard3D key={g.slug} game={g} />
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
