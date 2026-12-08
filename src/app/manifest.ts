import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bets Box",
    short_name: "Bets Box",
    description: "A points-only betting league for friends.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3ecdf",
    theme_color: "#1a1714",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
