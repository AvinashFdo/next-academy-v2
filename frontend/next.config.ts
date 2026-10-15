import type { NextConfig } from "next";
import path from "path";
import { IMAGE_HOSTS } from "./src/lib/imageHosts";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  images: {
    // The API's /uploads (from NEXT_PUBLIC_API_URL, so production works too) and
    // Google profile photos: see src/lib/imageHosts.ts.
    remotePatterns: IMAGE_HOSTS,
    // Next 16 blocks image optimization requests to hosts that resolve to
    // a private/loopback IP by default (SSRF hardening). The backend runs
    // on localhost in this dev setup, so that protection has to be
    // explicitly opted out of here — remotePatterns above still restricts
    // this to only localhost:5000/uploads/**, not any arbitrary host.
    dangerouslyAllowLocalIP: true,
  },
};

export default nextConfig;
