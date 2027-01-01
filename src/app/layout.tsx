import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-inter",
});

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-noto-sans-thai",
});

export const viewport: Viewport = {
  themeColor: "#059669",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  applicationName: "DailySale",
  title: {
    default: "DailySale — ระบบเก็บยอดขายรายวัน",
    template: "%s | DailySale",
  },
  description:
    "ระบบบันทึกยอดขายรายวันหลายสาขา แบ่งตามผลัด เช้า บ่าย ดึก และรวมทั้งวัน พร้อมกราฟเปรียบเทียบและมุมมอง Google Sheet",
  appleWebApp: {
    capable: true,
    title: "DailySale",
    statusBarStyle: "default",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={`${notoSansThai.variable} ${inter.variable}`}>
      <body className="min-h-screen bg-[#f6f8f7] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
