import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '5000',
        pathname: '/uploads/**',
      },
    ],
    // Next 16 blocks image optimization requests to hosts that resolve to
    // a private/loopback IP by default (SSRF hardening). The backend runs
    // on localhost in this dev setup, so that protection has to be
    // explicitly opted out of here — remotePatterns above still restricts
    // this to only localhost:5000/uploads/**, not any arbitrary host.
    dangerouslyAllowLocalIP: true,
  },
};

export default nextConfig;
