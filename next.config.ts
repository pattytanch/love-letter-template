import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export — the whole site builds to `out/` and can be dropped on
  // any static host (Vercel, Netlify, GitHub Pages, Cloudflare Pages).
  output: "export",
  images: { unoptimized: true },
  // Trailing slashes keep NFC links tidy on hosts that serve folders.
  trailingSlash: true,
  // keeps the dev overlay off the page while you preview
  devIndicators: false,
};

export default nextConfig;
