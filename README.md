# 3DGame (`https://3dgame.lho3ein.ir`)

کنسول بازی گروهی **سه‌بعدی (Three.js / WebGL)** تحت وب با تبدیل گوشی‌های موبایل به دسته‌های بی‌سیم بازی (تا ۱۰ نفر همزمان بدون نصب اپلیکیشن).

## معماری فنی (Vercel + WebRTC + Three.js)

1. **لایه انتقال هیبریدی (`src/lib/net/partyLink.ts`)**:
   - **WebRTC P2P (`RTCDataChannel`)**: ارتباط مستقیم زیر ۲ میلی‌ثانیه بین گوشی‌ها (`/pad`) و نمایشگر میزبان (`/host`).
   - **Fluid Cloud Relay Fallback**: سوییچ خودکار برای شبکه‌های اینترنت همراه با NAT سخت‌گیرانه (مثلاً گوشی 4G و سیستم وای‌فای خانگی).
   - **BroadcastChannel**: اتصال آنی زیر ۵ میلی‌ثانیه برای تست چند تب روی یک سیستم.
2. **سیگنالینگ بدون دیتابیس خارجی (`src/app/api/signal/route.ts`)**:
   - اجرا روی **Vercel Node.js Fluid Compute** در ریجن `fra1` با کش منطقه‌ای `@vercel/functions` (`getCache`) و اسلات‌های اتمیک بدون Race Condition + متریک‌های سفارشی `metric()`.
3. **موتور سه‌بعدی ماژولار (`src/lib/engine/threeEngine.ts` و `src/games/*`)**:
   - ۸ بازی کامل سه‌بعدی با بارگذاری پویا (`import()`)، سیستم ذرات، دوربین هوشمند چندنفره، هوش مصنوعی بات‌ها، سینتی‌سایزر صوتی WebAudio و پاک‌سازی کامل حافظه GPU (`disposeObject3D`).

## اجرای محلی

```bash
npm install
npm run dev
```
