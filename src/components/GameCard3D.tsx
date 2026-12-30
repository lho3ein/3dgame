import Link from "next/link";
import { Play, Users } from "lucide-react";
import type { Game3DMeta } from "@/lib/types";
import { GAME_CATEGORIES } from "@/lib/gamesCatalog";

export function GameCard3D({ game }: { game: Game3DMeta }) {
  const catLabels = game.cats
    .map((ck) => GAME_CATEGORIES.find((c) => c.key === ck)?.label)
    .filter(Boolean);

  return (
    <Link
      href={`/host?game=${game.slug}`}
      className="group flex flex-col justify-between rounded-2xl border border-[#1f2940] bg-[#0f1522] p-4 transition duration-200 hover:-translate-y-1 hover:border-[#36486e] hover:bg-[#131b2c]"
    >
      <div>
        {/* 3D Stylized Stage Preview Header */}
        <div
          className="relative mb-4 flex h-40 items-center justify-center overflow-hidden rounded-xl border border-white/10"
          style={{
            background: `radial-gradient(120% 90% at 50% 100%, ${game.accent}33, #090d16 75%)`,
          }}
        >
          {/* Perspective 3D Grid Floor */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 opacity-30"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255,255,255,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.16) 1px, transparent 1px)",
              backgroundSize: "20px 20px",
              transform: "perspective(180px) rotateX(58deg)",
              transformOrigin: "bottom",
            }}
          />

          <div className="relative z-10 flex flex-col items-center gap-1.5">
            <span className="text-5xl transition-transform duration-200 group-hover:scale-110">
              {game.emoji}
            </span>
            <span
              className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider uppercase"
              style={{
                backgroundColor: `${game.accent}24`,
                color: "#f8fafc",
                border: `1px solid ${game.accent}66`,
              }}
            >
              {game.enName}
            </span>
          </div>

          <span className="absolute top-2.5 right-2.5 rounded-full bg-[#22c55e] px-2.5 py-0.5 text-[11px] font-extrabold text-[#041b0c]">
            ۳بعدی رایگان
          </span>

          <span className=" tabular-nums absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#080b12]/85 px-2.5 py-0.5 text-[11px] font-semibold text-[#cbd5e1]">
            <Users className="h-3 w-3 text-[#22c55e]" />
            ۱–۱۰ نفر
          </span>
        </div>

        <div className="mb-2 flex flex-wrap gap-1.5">
          {catLabels.map((lbl) => (
            <span
              key={lbl}
              className="rounded-md bg-[#182136] px-2 py-0.5 text-[11px] font-semibold text-[#9aa6c1]"
            >
              {lbl}
            </span>
          ))}
        </div>

        <h3 className="mb-1.5 text-lg font-extrabold text-white group-hover:text-[#22c55e]">
          {game.name}
        </h3>
        <p className="line-clamp-2 text-xs leading-relaxed text-[#9aa6c1]">
          {game.desc}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-[#1c2539] pt-3 text-xs">
        <div className="flex items-center gap-2 text-[11px] text-[#8b96b2]">
          <span className="rounded bg-[#182136] px-1.5 py-0.5 font-bold text-white">
            A: {game.controls.aLabel}
          </span>
          <span className="rounded bg-[#182136] px-1.5 py-0.5 font-bold text-[#cbd5e1]">
            B: {game.controls.bLabel}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 font-extrabold text-[#22c55e]">
          <Play className="h-3.5 w-3.5 fill-current" />
          اجرا
        </span>
      </div>
    </Link>
  );
}
