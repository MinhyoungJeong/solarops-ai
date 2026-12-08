import type { Metadata } from "next";
import localFont from "next/font/local";
import { IBM_Plex_Mono } from "next/font/google";
import { LanguageProvider } from "@/lib/i18n";
import "./globals.css";

const wantedSans = localFont({
  src: "../fonts/WantedSansVariable.woff2",
  weight: "400 1000",
  display: "swap",
  variable: "--font-wanted-sans",
});

const plexMono = IBM_Plex_Mono({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SolarOps-ai",
  description:
    "AI-powered solar anomaly diagnostics, inspection prioritization, and inspection management.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${wantedSans.variable} ${plexMono.variable} bg-[#f7f7f5] font-sans text-ink antialiased`}
      >
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
