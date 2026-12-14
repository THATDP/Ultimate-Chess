import type { NextConfig } from "next";

const isGitHubPagesBuild = process.env.GITHUB_PAGES_BUILD === "true";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "/Ultimate-Chess";

const nextConfig: NextConfig = isGitHubPagesBuild
  ? {
      output: "export",
      distDir: "next-pages",
      basePath,
      trailingSlash: true,
      images: { unoptimized: true },
    }
  : {};

export default nextConfig;
