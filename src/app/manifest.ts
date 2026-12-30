import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "3DGame — کنسول بازی سه‌بعدی تحت وب",
    short_name: "3DGame",
    description: "گوشیتو تبدیل به دسته کن و بازی‌های سه‌بعدی گروهی اجرا کن",
    start_url: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#080b12",
    theme_color: "#080b12",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
