import "./fonts.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { text } from "@/text/vi";

export const metadata: Metadata = {
  title: { default: `${text.siteName}: ${text.tagline.toLowerCase()}`, template: `%s | ${text.siteName}` },
  description: text.description,
  icons: { icon: ["/icons/icon.svg", "/icons/icon-192.png"], apple: "/icons/home-screen-180.png" },
  appleWebApp: { title: text.siteName, statusBarStyle: "black" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#12060a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
