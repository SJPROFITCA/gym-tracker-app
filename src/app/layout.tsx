import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans-ui",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-display-ui",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#0b0c0e",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: {
    default: "HYPRO ULTRA — Entrenamiento y Salud",
    template: "%s | HYPRO ULTRA",
  },
  description:
    "App PWA de seguimiento de gimnasio por circuitos, progresión de cargas y métricas de Apple Health.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "HYPRO ULTRA",
  },
  icons: {
    icon: [
      { url: "/icons/favicon-hypro.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-192x192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${plusJakarta.variable} ${barlowCondensed.variable} ${geistMono.variable} antialiased dark`}
    >
      <body className="min-h-[100dvh] flex flex-col text-[#F4F2ED] selection:bg-[#E6C76B]/30 selection:text-[#F4F2ED]">
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
