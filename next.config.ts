import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow ESP32 / tunnel hosts to call the Next.js app during local tunneling.
  // Example when using ngrok: allowedDevOrigins: ["abc123.ngrok-free.app"]
  // See https://nextjs.org/docs/app/api-reference/config/next-config-js/allowedDevOrigins
  // allowedDevOrigins: ["*.ngrok-free.app", "*.trycloudflare.com"],
};

export default nextConfig;
