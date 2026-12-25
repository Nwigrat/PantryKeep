import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/manrope/index.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "PantryKeep",
  description: "Manage your budget, weekly meals, grocery trips and pantry.",
  appleWebApp: { capable: true, title: "PantryKeep", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png", icon: "/icon-192.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#08654f",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
