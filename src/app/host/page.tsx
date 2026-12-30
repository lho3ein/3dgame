import { Suspense } from "react";
import { HostConsole } from "@/components/HostConsole";

export const metadata = {
  title: "لابی کنسول ۳بعدی — 3DGame",
};

export default function HostPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#080b12] text-sm font-bold text-[#9aa6c1]">
          در حال بارگذاری کنسول سه‌بعدی...
        </div>
      }
    >
      <HostConsole />
    </Suspense>
  );
}
