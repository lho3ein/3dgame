"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Gamepad2, Menu, Play, Smartphone, X } from "lucide-react";

const NAV_ITEMS = [
  { href: "/games", label: "بازی‌های ۳بعدی" },
  { href: "/architecture", label: "معماری سیستم" },
  { href: "/faq", label: "سوالات متداول" },
  { href: "/pad", label: "ورود با کد اتاق" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#1d263b] bg-[#080b12]/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-7">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-lg font-black tracking-tight text-white"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#22c55e] text-[#041b0c]">
              <Gamepad2 className="h-5 w-5" />
            </span>
            <span>3DGame</span>
            <span className="rounded-md border border-[#24304a] bg-[#121929] px-2 py-0.5 text-[11px] font-bold text-[#9aa6c1]">
              WebGL
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    active
                      ? "font-bold text-[#22c55e]"
                      : "text-[#9aa6c1] transition-colors hover:text-white"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/pad"
            className="hidden items-center gap-1.5 rounded-xl border border-[#24304a] bg-[#121929] px-3.5 py-2 text-xs font-bold text-[#d8e0f2] transition hover:border-[#394b73] hover:text-white sm:inline-flex"
          >
            <Smartphone className="h-3.5 w-3.5 text-[#22c55e]" />
            <span>دسته موبایل</span>
          </Link>
          <Link
            href="/host"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#22c55e] px-4 py-2 text-sm font-extrabold text-[#041b0c] transition hover:bg-[#34d970]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>شروع بازی</span>
          </Link>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#24304a] bg-[#121929] text-white md:hidden"
            aria-label="منوی سایت"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[#1d263b] bg-[#0c111d] px-4 py-3 md:hidden">
          <div className="flex flex-col gap-2">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-sm font-semibold text-[#d6def0] hover:bg-[#161e30]"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
