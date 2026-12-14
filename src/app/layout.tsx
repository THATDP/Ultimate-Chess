import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import Shell from "@/components/Shell";

export const metadata: Metadata = {
  title: "ULTIMATE CHESS — o universo definitivo do xadrez",
  description: "Xadrez clássico, variantes, IAs com Stockfish, escola do zero, treinamento, análise, 3D, multiplayer e torneios.",
};
export const viewport: Viewport = { themeColor: "#0b0d14", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="dark" suppressHydrationWarning>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
