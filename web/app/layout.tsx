import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000"),
  title: { default: "Standpoint: sit before you book", template: "%s | Standpoint" },
  description: "See the view from any seat in 3D before you book it. Films, cricket, football and Formula 1 in seven Indian cities. A demo: no real money or tickets.",
};
export const viewport: Viewport = { themeColor: "#000000" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="antialiased">
      <body>{children}</body>
    </html>
  );
}
