import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const poppins = Poppins({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-poppins" });
const inter = Inter({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "CitySweep — Barangay Sapang Biabas",
  description: "Web-based reporting and GIS-assisted dispatch system",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/images/logo.png" },
};

export const viewport: Viewport = { themeColor: "#2e9e5b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${poppins.variable} ${inter.variable}`}>
      <body>{children}</body>
    </html>
  );
}
