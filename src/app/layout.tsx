import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";

const vazirmatn = Vazirmatn({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "3DGame — گوشیتو دسته کن، سه‌بعدی بازی کن!",
  description:
    "کنسول بازی سه‌بعدی تحت وب: بدون نصب برنامه، QR را با موبایل اسکن کن و تا ۱۰ نفر همزمان بازی‌های سه‌بعدی WebGL اجرا کن.",
  metadataBase: new URL("https://3dgame.lho3ein.ir"),
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  openGraph: {
    title: "3DGame — گوشیتو دسته کن، سه‌بعدی بازی کن!",
    description:
      "با اسکن یک QR گوشی‌های موبایل را به دسته بی‌سیم تبدیل کن و روی لپ‌تاپ یا تلویزیون تا ۱۰ نفر بازی سه‌بعدی انجام بده.",
    type: "website",
    locale: "fa_IR",
  },
};

export const viewport: Viewport = {
  themeColor: "#080b12",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body className={`${vazirmatn.className} min-h-screen bg-[#080b12] text-[#f3f6fc]`}>
        {children}
      </body>
    </html>
  );
}
