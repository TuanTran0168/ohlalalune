import "./fonts.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { text } from "@/text/vi";

export const metadata: Metadata = {
  title: { default: `${text.siteName}: ${text.tagline.toLowerCase()}`, template: `%s | ${text.siteName}` },
  description: "Đi nghe nhạc phòng trà từ xa: cả phòng nghe cùng một đoạn, cùng một lúc.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#12060a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
