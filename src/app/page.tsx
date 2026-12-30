import Link from "next/link";
import {
  Cpu,
  Gamepad2,
  Layers,
  Play,
  QrCode,
  Smartphone,
  Tv,
  Wifi,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Hero3DDiorama } from "@/components/Hero3DDiorama";
import { GameCard3D } from "@/components/GameCard3D";
import { GAMES_3D } from "@/lib/gamesCatalog";

export default function HomePage() {
  const featured = GAMES_3D.slice(0, 4);
  const moreGames = GAMES_3D.slice(4, 8);

  return (
    <div className="flex min-h-screen flex-col bg-[#080b12]">
      <SiteHeader />

      <main className="flex-1">
        {/* Section 1: Public Opening / Hero */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-9 px-4 pt-10 pb-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:pt-16">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#22c55e]/30 bg-[#22c55e]/10 px-3.5 py-1 text-xs font-bold text-[#86efac]">
              <span className="h-2 w-2 rounded-full bg-[#22c55e]" />
              کنسول بازی سه‌بعدی مستقیم داخل مرورگر • بدون نصب برنامه
            </div>

            <h1 className="text-3xl leading-[1.25] font-black tracking-tight text-white sm:text-5xl">
              گوشیتو دسته کن،
              <br />
              <span className="text-[#22c55e]">سه‌بعدی</span> بازی کن!
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#9aa6c1]">
              صفحه بازی را روی لپ‌تاپ، کامپیوتر یا تلویزیون باز کن و با دوربین
              موبایل QR را اسکن کن؛ هر گوشی تبدیل به یک دسته بی‌سیم می‌شود تا ۱
              الی ۱۰ نفر همزمان بازی‌های سه‌بعدی اجرا کنید.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/host"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#22c55e] px-6 py-3.5 text-base font-black text-[#041b0c] shadow-lg transition hover:bg-[#34d970]"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>شروع بازی</span>
              </Link>
              <Link
                href="/pad"
                className="inline-flex items-center gap-2 rounded-2xl border border-[#263350] bg-[#121929] px-5 py-3.5 text-sm font-extrabold text-white transition hover:border-[#3c507c]"
              >
                <Smartphone className="h-4 w-4 text-[#22c55e]" />
                <span>ورود با کد اتاق</span>
              </Link>
              <Link
                href="/games"
                className="inline-flex items-center gap-2 rounded-2xl border border-transparent px-4 py-3.5 text-sm font-bold text-[#9aa6c1] hover:text-white"
              >
                <span>همه ۸ بازی سه‌بعدی ←</span>
              </Link>
            </div>
          </div>

          <Hero3DDiorama />
        </section>

        {/* Section 2: 3 Steps Onboarding */}
        <section className="border-y border-[#172033] bg-[#0b0f19] py-12">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="mb-7 text-xl font-black text-white">
              چطور در ۱۰ ثانیه شروع کنیم؟
            </h2>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="rounded-2xl border border-[#1e283e] bg-[#0f1522] p-5">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#22c55e]/15 text-lg font-black text-[#22c55e]">
                  ۱
                </div>
                <h3 className="mb-1.5 text-base font-extrabold text-white">
                  صفحه میزبان را باز کن
                </h3>
                <p className="text-xs leading-relaxed text-[#9aa6c1]">
                  روی لپ‌تاپ، کامپیوتر یا مرورگر تلویزیون دکمه «شروع بازی» را
                  بزن تا لابی سه‌بعدی و کد ۶ رقمی اتاق ساخته شود.
                </p>
              </div>

              <div className="rounded-2xl border border-[#1e283e] bg-[#0f1522] p-5">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#22c55e]/15 text-lg font-black text-[#22c55e]">
                  ۲
                </div>
                <h3 className="mb-1.5 text-base font-extrabold text-white">
                  QR را با موبایل اسکن کن
                </h3>
                <p className="text-xs leading-relaxed text-[#9aa6c1]">
                  هر بازیکن با اسکن QR (یا واردکردن کد اتاق در صفحه دسته) بدون
                  نصب هیچ اپلیکیشنی گوشی خودش را به دسته بازی تبدیل می‌کند.
                </p>
              </div>

              <div className="rounded-2xl border border-[#1e283e] bg-[#0f1522] p-5">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-[#22c55e]/15 text-lg font-black text-[#22c55e]">
                  ۳
                </div>
                <h3 className="mb-1.5 text-base font-extrabold text-white">
                  با جوی‌استیک بازی را انتخاب کن
                </h3>
                <p className="text-xs leading-relaxed text-[#9aa6c1]">
                  اولین گوشی ادمین اتاق می‌شود؛ با جوی‌استیک بین بازی‌های
                  سه‌بعدی حرکت کن و دکمه A را برای ورود به میدان بزن!
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Featured 3D Games */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="mb-7 flex items-end justify-between">
            <div>
              <h2 className="text-2xl font-black text-white">
                محبوب‌ترین بازی‌های سه‌بعدی
              </h2>
              <p className="mt-1 text-xs text-[#9aa6c1]">
                تمام بازی‌ها رایگان، بدون ثبت‌نام و دارای فیزیک و نورپردازی زنده
                Three.js هستند.
              </p>
            </div>
            <Link
              href="/games"
              className="text-xs font-extrabold text-[#22c55e] hover:underline"
            >
              نمایش همه ۸ بازی ←
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.map((game) => (
              <GameCard3D key={game.slug} game={game} />
            ))}
          </div>
        </section>

        {/* Section 4: Survival & Arena 3D Games */}
        <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
          <div className="mb-7">
            <h2 className="text-2xl font-black text-white">
              بازی‌های بقا، مهارتی و رقابتی ۳بعدی
            </h2>
            <p className="mt-1 text-xs text-[#9aa6c1]">
              مناسب دورهمی‌های شلوغ تا ۱۰ نفر یا رقابت تکنفره با ربات‌های هوشمند
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {moreGames.map((game) => (
              <GameCard3D key={game.slug} game={game} />
            ))}
          </div>
        </section>

        {/* Section 5: Mobile Wireless Controller Anatomy */}
        <section className="border-y border-[#172033] bg-[#0b0f19] py-14">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-2">
            <div className="space-y-4">
              <h2 className="text-2xl font-black text-white">
                طراحی اختصاصی دسته لمسی موبایل
              </h2>
              <p className="text-sm leading-relaxed text-[#9aa6c1]">
                رابط صفحه <code className="text-white">/pad</code> طوری طراحی شده
                که بدون نگاه‌کردن به صفحه گوشی و فقط با حس لمس شست‌ها، کنترل
                دقیق ۳۶۰ درجه در فضای سه‌بعدی داشته باشی:
              </p>
              <ul className="space-y-2.5 text-xs leading-relaxed text-[#cbd5e1]">
                <li>
                  • <b className="text-[#22c55e]">جوی‌استیک آنالوگ شناور:</b> هر
                  جای نیمه چپ صفحه را لمس کنی، مرکز جوی‌استیک زیر انگشتت قرار
                  می‌گیرد.
                </li>
                <li>
                  • <b className="text-[#38bdf8]">دکمه‌های هوشمند A و B:</b> نام
                  و رنگ دکمه‌ها متناسب با هر بازی (نیترو، شلیک، پرش، بمب رنگ)
                  به‌صورت زنده عوض می‌شود.
                </li>
                <li>
                  • <b className="text-[#f59e0b]">ویبره و حالت تاچ‌پد ادمین:</b>{" "}
                  هنگام برخورد، انفجار و گل‌زدن گوشی ویبره می‌زند و ادمین می‌تواند
                  گوشی را به ماوس لمسی تلویزیون تبدیل کند.
                </li>
              </ul>
            </div>

            {/* Visual Mock of the Landscape Phone Controller */}
            <div
              dir="ltr"
              className="mx-auto flex h-56 w-full max-w-md flex-col justify-between rounded-[2rem] border-2 border-[#2a3858] bg-[#090d18] p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px]">
                <span className="flex items-center gap-1.5 font-bold text-white">
                  <span className="h-3 w-3 rounded-full bg-[#ef4444]" />
                  حسین (ادمین)
                </span>
                <span className="text-[#9aa6c1]">P2P • 2ms</span>
                <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" />
              </div>

              <div className="flex flex-1 items-center justify-between px-4">
                <div className="relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-white/20 bg-[#11182c]">
                  <div className="h-12 w-12 rounded-full border-2 border-[#ef4444] bg-[#1e2946] shadow-[0_0_18px_#ef4444]" />
                </div>

                <div className="flex items-center gap-4">
                  <div className="mt-8 flex h-16 w-16 items-center justify-center rounded-full border-2 border-slate-400 bg-[#1b233d] text-xs font-black text-white">
                    دریفت
                  </div>
                  <div className="-mt-4 flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#ef4444] bg-[#3b1520] text-sm font-black text-white shadow-[0_0_20px_#ef444480]">
                    نیترو 🔥
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 6: Solo + AI Bots & 10-Player Scaling */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-[#1f2940] bg-[#0f1522] p-6">
              <Gamepad2 className="mb-3 h-7 w-7 text-[#22c55e]" />
              <h3 className="mb-2 text-base font-extrabold text-white">
                تک‌نفره با کیبورد و بات هوشمند
              </h3>
              <p className="text-xs leading-relaxed text-[#9aa6c1]">
                تنها هستی؟ کافی است وارد لابی شوی و Enter بزنی؛ هوش مصنوعی ۳
                حریف سه‌بعدی با مسیر‌یابی و هدف‌گیری پویا برایت می‌سازد.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1f2940] bg-[#0f1522] p-6">
              <QrCode className="mb-3 h-7 w-7 text-[#38bdf8]" />
              <h3 className="mb-2 text-base font-extrabold text-white">
                اسکنر QR داخلی و کد فارسی/انگلیسی
              </h3>
              <p className="text-xs leading-relaxed text-[#9aa6c1]">
                در صفحه دسته موبایل هم اسکنر مستقیم دوربین تعبیه شده و هم ورود
                دستی اعداد فارسی و انگلیسی بدون هیچ دردسری کار می‌کند.
              </p>
            </div>

            <div className="rounded-2xl border border-[#1f2940] bg-[#0f1522] p-6">
              <Tv className="mb-3 h-7 w-7 text-[#f59e0b]" />
              <h3 className="mb-2 text-base font-extrabold text-white">
                دوربین هوشمند تلویزیونی
              </h3>
              <p className="text-xs leading-relaxed text-[#9aa6c1]">
                دوربین سه‌بعدی مرکز ثقل تمام بازیکن‌های زنده را دنبال کرده و زوم
                خودکار انجام می‌دهد تا هیچ بازیکنی از کادر تلویزیون بیرون نماند.
              </p>
            </div>
          </div>
        </section>

        {/* Section 7: Architecture Overview */}
        <section className="border-t border-[#172033] bg-[#0b0f19] py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-2xl font-black text-white">
                  معماری مهندسی بدون تأخیر روی Vercel
                </h2>
                <p className="mt-1 text-xs text-[#9aa6c1]">
                  ترکیب ارتباط مستقیم WebRTC P2P، سیگنالینگ Fluid Compute و بارگذاری
                  ماژولار Three.js
                </p>
              </div>
              <Link
                href="/architecture"
                className="text-xs font-extrabold text-[#22c55e] hover:underline"
              >
                مطالعه کامل معماری سیستم ←
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="rounded-2xl border border-[#1e283e] bg-[#0f1522] p-5">
                <Wifi className="mb-2.5 h-6 w-6 text-[#22c55e]" />
                <h3 className="mb-1.5 text-sm font-extrabold text-white">
                  ۱. شبکه سه‌لایه (WebRTC P2P + Relay)
                </h3>
                <p className="text-xs leading-relaxed text-[#9aa6c1]">
                  داده‌های جوی‌استیک با نرخ ۳۰ تا ۶۰ هرتز مستقیماً بین گوشی و
                  مرورگر کامپیوتر از طریق WebRTC DataChannel جابه‌جا می‌شوند و در
                  شبکه‌های اینترنت همراه با NAT سخت‌گیرانه، خودکار روی Relay کلود
                  سوییچ می‌کنند.
                </p>
              </div>

              <div className="rounded-2xl border border-[#1e283e] bg-[#0f1522] p-5">
                <Cpu className="mb-2.5 h-6 w-6 text-[#38bdf8]" />
                <h3 className="mb-1.5 text-sm font-extrabold text-white">
                  ۲. سیگنالینگ Vercel Fluid + Runtime Cache
                </h3>
                <p className="text-xs leading-relaxed text-[#9aa6c1]">
                  سرور سیگنالینگ روی ریجن فرانکفورت (<code>fra1</code>) با
                  صندوق‌های اسلات‌بندی‌شده بدون تداخل (Zero-Race Slot Mailboxes) تا
                  ۱۰ اسکن همزمان QR را مدیریت می‌کند.
                </p>
              </div>

              <div className="rounded-2xl border border-[#1e283e] bg-[#0f1522] p-5">
                <Layers className="mb-2.5 h-6 w-6 text-[#f59e0b]" />
                <h3 className="mb-1.5 text-sm font-extrabold text-white">
                  ۳. موتور ماژولار Three.js با آزادسازی VRAM
                </h3>
                <p className="text-xs leading-relaxed text-[#9aa6c1]">
                  هر بازی سه‌بعدی در یک باندل مستقل بارگذاری می‌شود (On-Demand
                  Dynamic Import) و هنگام خروج به لابی تمام Geometry و Materialها
                  از حافظه GPU پاک‌سازی می‌شوند.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 8: Final CTA */}
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
          <div className="rounded-3xl border border-[#22314e] bg-[#0f1522] px-6 py-12">
            <h2 className="text-2xl font-black text-white sm:text-3xl">
              آماده‌ای اتاق سه‌بعدی خودت را بسازی؟
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-[#9aa6c1]">
              همین الان بدون ثبت‌نام وارد لابی کنسول شو، QR را با دوستانت اسکن
              کن یا تکنفره بازی کن.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/host"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#22c55e] px-7 py-3.5 text-base font-black text-[#041b0c] hover:bg-[#34d970]"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>ورود به کنسول میزبان</span>
              </Link>
              <Link
                href="/pad"
                className="inline-flex items-center gap-2 rounded-2xl border border-[#283655] bg-[#151d30] px-6 py-3.5 text-sm font-extrabold text-white hover:border-[#3c507c]"
              >
                <Smartphone className="h-4 w-4 text-[#22c55e]" />
                <span>باز کردن دسته موبایل</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
