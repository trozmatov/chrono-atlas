import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "ChronoAtlas — Historical Geopolitical & Civilizational Research Platform",
  description:
    "Closed academic historical atlas (3000 BCE – 2026 CE) with 2D/3D Vector Globe, JDN 60 FPS Timeline, Dynasties, Silk Road, Demographics, and Spatial Diff.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="uz">
      <body className="antialiased overflow-x-hidden">{children}</body>
    </html>
  );
}
