import Link from "next/link";
import { Cpu, Layers, Network, Play, ShieldCheck, Volume2 } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata = {
  title: "معماری فنی سیستم — 3DGame",
};

export default function ArchitecturePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080b12]">
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6">
        <div className="mb-10 space-y-3">
          <span className="rounded-full border border-[#22c55e]/40 bg-[#22c55e]/10 px-3 py-1 text-xs font-extrabold text-[#86efac]">
            Architecture Blueprint • Vercel + WebRTC + Three.js
          </span>
          <h1 className="text-3xl font-black text-white sm:text-4xl">
            معماری مهندسی پلتفرم کنسول سه‌بعدی 3DGame
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-[#9aa6c1]">
            برای اجرای روان بازی‌های سه‌بعدی ۶۰ فریم‌برثانیه روی Vercel بدون نیاز به
            سرور VPS مجزا و بدون تأخیر محسوس در کنترلرهای موبایل، معماری سیستم در
            ۴ لایه مستقل و مقیاس‌پذیر طراحی شده است:
          </p>
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[#1f2940] bg-[#0f1522] p-6 sm:p-8">
            <div className="mb-3 flex items-center gap-3">
              <Network className="h-6 w-6 text-[#22c55e]" />
              <h2 className="text-xl font-black text-white">
                لایه ۱: انتقال هیبریدی سه‌مسیره (WebRTC P2P + Cloud Relay + Local)
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#cbd5e1]">
              در کنسول‌های مبتنی بر مرورگر، سرور نباید در مسیر لحظه‌به‌لحظه حرکت
              جوی‌استیک قرار بگیرد. در 3DGame سرور Vercel فقط نقش «معرف اولیه
              (Signaling)» را ایفا می‌کند و پس از تبادل بسته SDP، کانال مستقیم{" "}
              <code className="text-[#86efac]">RTCDataChannel</code> بین گوشی‌ها
              و مرورگر میزبان برقرار می‌شود:
            </p>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#9aa6c1]">
              <li>
                • <b className="text-white">مسیر اول (WebRTC P2P):</b> روی وای‌فای
                مشترک یا هات‌اسپات موبایل، تأخیر ورودی زیر ۲ میلی‌ثانیه است و هیچ
                ترافیکی از سرور عبور نمی‌کند.
              </li>
              <li>
                • <b className="text-white">مسیر دوم (Fluid Relay Fallback):</b>{" "}
                برخلاف نمونه‌های کلاسیک که هنگام اتصال اینترنت سیم‌کارت (Symmetric
                4G NAT) به اینترنت خانگی قطع می‌شوند، اگر کانال P2P ظرف ۴.۵ ثانیه
                باز نشود، دسته موبایل به‌صورت خودکار روی کانال Relay کم‌حجم با
                ادغام فریم‌های ورودی (Input Frame Coalescing) سوییچ می‌کند.
              </li>
              <li>
                • <b className="text-white">مسیر سوم (BroadcastChannel):</b> هنگام
                تست همزمان در تب‌های یک مرورگر، اتصال در ۵ میلی‌ثانیه بدون مصرف
                شبکه برقرار می‌شود.
              </li>
            </ul>
          </div>

          <div className="rounded-3xl border border-[#1f2940] bg-[#0f1522] p-6 sm:p-8">
            <div className="mb-3 flex items-center gap-3">
              <Cpu className="h-6 w-6 text-[#38bdf8]" />
              <h2 className="text-xl font-black text-white">
                لایه ۲: سیگنالینگ بدون دیتابیس خارجی روی Vercel Fluid Compute
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#cbd5e1]">
              سرویس <code className="text-[#38bdf8]">/api/signal</code> روی
              Node.js Fluid Compute در ریجن فرانکفورت (<code>fra1</code> — کمترین
              پینگ به ایران) پین شده و از حافظه دولایه (حافظه Instance گرم +{" "}
              <code className="text-[#38bdf8]">@vercel/functions getCache</code>{" "}
              مشترک منطقه‌ای) استفاده می‌کند. برای جلوگیری از تداخل همزمانی
              (Race Condition) هنگام اسکن QR توسط ۱۰ نفر در یک ثانیه، هر گوشی در
              اسلات مستقل خودش (<code>offer:ROOM:SLOT</code>) می‌نویسد.
            </p>
          </div>

          <div className="rounded-3xl border border-[#1f2940] bg-[#0f1522] p-6 sm:p-8">
            <div className="mb-3 flex items-center gap-3">
              <Layers className="h-6 w-6 text-[#f59e0b]" />
              <h2 className="text-xl font-black text-white">
                لایه ۳: موتور سه‌بعدی ماژولار Three.js با مدیریت کامل حافظه GPU
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#cbd5e1]">
              به‌جای تحمیل رندرهای اضافی React در حلقه ۶۰ فریم بازی، منطق فیزیک،
              برخوردها، سیستم ذرات (<code>BurstSystem3D</code>) و دوربین هوشمند
              چندنفره (<code>BroadcastCamera3D</code>) به‌صورت Imperative روی
              WebGL اجرا می‌شوند. هر بازی با{" "}
              <code className="text-[#fbbf24]">import()</code> پویا فقط در لحظه
              انتخاب دانلود شده و در زمان خروج با پیمایش کامل درخت صحنه (
              <code>disposeObject3D</code>) تمام حافظه گرافیکی را آزاد می‌کند.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-3xl border border-[#1f2940] bg-[#0f1522] p-6">
              <div className="mb-2.5 flex items-center gap-2.5">
                <Volume2 className="h-5 w-5 text-[#22c55e]" />
                <h3 className="text-base font-black text-white">
                  سینتی‌سایزر صوتی رویه‌ای (Zero-Asset Audio)
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-[#9aa6c1]">
                تمام افکت‌های صوتی (شمارش معکوس، شلیک، انفجار، نیترو، پرش، امتیاز)
                و موسیقی پس‌زمینه مستقیماً با WebAudio API تولید می‌شوند؛ بنابراین
                حجم دانلود فایل صوتی صفر است و بلافاصله اجرا می‌شود.
              </p>
            </div>

            <div className="rounded-3xl border border-[#1f2940] bg-[#0f1522] p-6">
              <div className="mb-2.5 flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[#38bdf8]" />
                <h3 className="text-base font-black text-white">
                  پایداری در شبکه ایران (Zero Third-Party Dependency)
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-[#9aa6c1]">
                تولید کد QR، اسکنر دوربین موبایل (<code>jsQR</code>) و سرور
                سیگنالینگ همگی روی دامنه اصلی <code>3dgame.lho3ein.ir</code> اجرا
                می‌شوند تا اختلال سرویس‌های بیرونی هیچ تأثیری روی اتصال دسته‌ها
                نگذارد.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-10 text-center">
          <Link
            href="/host"
            className="inline-flex items-center gap-2 rounded-2xl bg-[#22c55e] px-7 py-3.5 text-sm font-black text-[#041b0c] hover:bg-[#34d970]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>تست زنده معماری در لابی سه‌بعدی</span>
          </Link>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
