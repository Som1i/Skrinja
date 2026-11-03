import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: "Skrinja – osebni proračun",
  description:
    "Prototip lokalno gostovane aplikacije za osebni proračun po metodi ničelnega proračuna s povezavo do slovenskih bank.",
  applicationName: "Skrinja",
  appleWebApp: { capable: true, title: "Skrinja", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#08060e" },
    { media: "(prefers-color-scheme: light)", color: "#f6f4fb" },
  ],
};

// Nastavi temo pred prvim izrisom, da ni utripa. Privzeto: temna (črno-vijolična).
const themeScript = `(function(){try{var t=localStorage.getItem("skrinja:theme")||"dark";if(t==="system"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="dark"}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="sl" data-theme="dark" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
