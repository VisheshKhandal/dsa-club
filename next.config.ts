import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NOTEBOOK_QA_BUILD_DIR || ".next",
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
    optimizePackageImports: [
      "lucide-react",
      "date-fns",
      "framer-motion",
      "@xyflow/react",
      "clsx",
      "tailwind-merge",
    ],
  },
  serverExternalPackages: ["mongoose", "bcrypt"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  async redirects() {
    return [
      { source: "/profile", destination: "/account", permanent: false },
    ];
  },
};

export default nextConfig;
