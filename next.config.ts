import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["three"],
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: "/favicon.ico",
        destination: "/icon.svg",
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/host.html",
        destination: "/host",
        permanent: true,
      },
      {
        source: "/pad.html",
        destination: "/pad",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
