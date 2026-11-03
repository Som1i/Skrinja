import type { MetadataRoute } from "next";

// PWA: aplikacijo je mogoče namestiti na telefon (FZ-21).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Skrinja – osebni proračun",
    short_name: "Skrinja",
    description: "Osebni proračun po metodi ničelnega proračuna.",
    start_url: "/",
    display: "standalone",
    background_color: "#08060e",
    theme_color: "#08060e",
    lang: "sl",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
