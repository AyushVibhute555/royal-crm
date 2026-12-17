import type { Metadata } from "next";
import { Inter, Noto_Sans_Kannada } from "next/font/google";
import type { ReactNode } from "react";
import { ThemeWrapper } from "@/components/providers";
import { PUBLIC_APP_NAME } from "@/lib/env";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoKannada = Noto_Sans_Kannada({
  subsets: ["kannada", "latin"],
  weight: ["400", "700"],
  variable: "--font-kannada",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${PUBLIC_APP_NAME} | Lead & Sales CRM`,
    template: `%s | ${PUBLIC_APP_NAME} CRM`,
  },
  description:
    "Private lead management, plot inventory, WhatsApp inbox, and marketing ROI platform for Royal Infra Realty.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${notoKannada.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-background font-sans text-foreground antialiased"
      >
        <ThemeWrapper>{children}</ThemeWrapper>
      </body>
    </html>
  );
}
