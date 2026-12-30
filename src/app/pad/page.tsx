import { Suspense } from "react";
import { PadController } from "@/components/PadController";

export const metadata = {
  title: "دسته بازی موبایل — 3DGame",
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
