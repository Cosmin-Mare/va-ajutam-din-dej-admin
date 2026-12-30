/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Everything here is behind the login: no CDN may keep a copy, and no search engine may list it.
  async headers() {
    return [
      {
        source: "/((?!_next/static/).*)",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
