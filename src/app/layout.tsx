import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "中国象棋在线对战",
  description: "中国象棋 WebSocket 在线两人对战",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
