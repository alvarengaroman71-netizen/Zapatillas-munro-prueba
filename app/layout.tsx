import type { Metadata, Viewport } from "next";
import { Archivo, Big_Shoulders } from "next/font/google";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap" });
const hombros = Big_Shoulders({ subsets: ["latin"], weight: ["700", "800", "900"], variable: "--font-hombros", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Zapatillas Munro", template: "%s · Zapatillas Munro" },
  description: "Zapatillas urbanas y lifestyle. Envíos a coordinar por WhatsApp.",
};

export const viewport: Viewport = { themeColor: "#1b1e24", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" className={`${archivo.variable} ${hombros.variable}`}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
