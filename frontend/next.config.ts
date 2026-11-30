import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Export a static site; `next build` creates `out/index.html` for deployment.
  output: "export",
};

export default nextConfig;
