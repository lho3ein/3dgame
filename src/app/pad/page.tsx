import { Suspense } from "react";
import type { Viewport } from "next";
import { PadController } from "@/components/PadController";

export const metadata = {
  title: "دسته بازی موبایل — 3DGame",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent" as const,
    title: "3DGame Pad",
  },
};

export const viewport: Viewport = {
  themeColor: "#080b14",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function PadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#080b12] text-sm font-bold text-[#9aa6c1]">
          در حال آماده‌سازی دسته بازی...
        </div>
      }
    >
      <PadController />
    </Suspense>
  );
}
