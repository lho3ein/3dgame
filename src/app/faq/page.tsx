import Link from "next/link";
import { Play } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata = {
  title: "سوالات متداول و راهنما — 3DGame",
};

const FAQS = [
  {
    q: "آیا لازم است روی گوشی موبایل برنامه‌ای نصب کنیم؟",
    a: "خیر! همه چیز مستقیم داخل مرورگر گوشی (Chrome یا Safari) کار می‌کند. کافی است QR صفحه بازی را اسکن کنید یا وارد 3dgame.lho3ein.ir/pad شوید.",
  },
  {
    q: "چند نفر می‌توانند همزمان بازی کنند؟",
    a: "در هر اتاق تا ۱۰ گوشی موبایل همزمان می‌توانند وصل شوند. اگر کمتر از ۴ نفر باشید نیز می‌توانید گزینه «ربات‌های هوشمند حریف» را روشن بگذارید تا رقابت هیجان‌انگیزتر شود.",
  },
  {
    q: "اگر گوشی روی اینترنت سیم‌کارت (4G/5G) و لپ‌تاپ روی وای‌فای خانه باشد وصل می‌شود؟",
    a: "بله! بهترین و سریع‌ترین حالت زمانی است که همه روی یک وای‌فای یا هات‌اسپات باشند (اتصال مستقیم P2P زیر ۲ میلی‌ثانیه)، اما اگر روی دو اینترنت متفاوت هم باشید سیستم به‌صورت خودکار از مسیر Cloud Relay شما را متصل می‌کند.",
  },
  {
    q: "چطور بین بازی‌های سه‌بعدی جابه‌جا شویم یا بازی را تمام کنیم؟",
    a: "اولین گوشی‌ای که به اتاق وصل می‌شود «ادمین اتاق (👑)» است. ادمین با جوی‌استیک گوشی بازی را انتخاب می‌کند، با دکمه A شروع می‌کند و وسط بازی با دو بار زدن دکمه قرمز بالای گوشی می‌تواند به لابی برگردد.",
  },
  {
    q: "آیا بدون گوشی و فقط با کیبورد لپ‌تاپ هم می‌توانم تست کنم؟",
    a: "بله! در صفحه لابی روی هر بازی کلیک کنید یا Enter بزنید؛ با کلیدهای WASD یا جهت‌نماها حرکت کنید و از Space (دکمه A) و Shift (دکمه B) استفاده کنید.",
  },
];

export default function FaqPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080b12]">
      <SiteHeader />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="mb-2 text-3xl font-black text-white">
          سوالات متداول و راهنمای اتصال
        </h1>
        <p className="mb-8 text-sm text-[#9aa6c1]">
          پاسخ سوال‌های رایج برای راه‌اندازی دورهمی روی لپ‌تاپ، کامپیوتر و تلویزیون
        </p>

        <div className="space-y-4">
          {FAQS.map((item) => (
            <div
              key={item.q}
              className="rounded-2xl border border-[#1f2940] bg-[#0f1522] p-5"
            >
              <h2 className="mb-2 text-base font-extrabold text-white">
                {item.q}
              </h2>
              <p className="text-xs leading-relaxed text-[#9aa6c1]">{item.a}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 text-center">
          <Link
            href="/host"
            className="inline-flex items-center gap-2 rounded-2xl bg-[#22c55e] px-6 py-3.5 text-sm font-black text-[#041b0c]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>ورود به کنسول بازی</span>
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
