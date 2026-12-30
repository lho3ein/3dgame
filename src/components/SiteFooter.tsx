import Link from "next/link";
import { Gamepad2 } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="border-t border-[#1a2235] bg-[#06090f] py-10 text-sm text-[#8b96b2]">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 font-black text-white">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#22c55e] text-[#041b0c]">
              <Gamepad2 className="h-4 w-4" />
            </span>
            <span>3DGame.lho3ein.ir</span>
          </div>
          <p className="text-xs leading-relaxed text-[#7c87a3]">
            کنسول بازی سه‌بعدی تحت وب — گوشی‌های موبایل، دسته بی‌سیم بازی می‌شوند (تا ۱۰ نفر همزمان بدون نصب اپ).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs font-semibold">
          <Link href="/host" className="hover:text-white">
            کنسول میزبان
          </Link>
          <Link href="/pad" className="hover:text-white">
            دسته موبایل
          </Link>
          <Link href="/games" className="hover:text-white">
            همه بازی‌ها
          </Link>
          <Link href="/architecture" className="hover:text-white">
            معماری فنی
          </Link>
          <Link href="/faq" className="hover:text-white">
            راهنما
          </Link>
        </div>
      </div>
    </footer>
  );
}
