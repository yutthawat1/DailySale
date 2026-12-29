import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DailySale — ระบบเก็บยอดขายรายวันหลายสาขา",
  description:
    "ระบบบันทึกยอดขายรายวัน แบ่งตามผลัด เช้า บ่าย ดึก และรวมทั้งวัน พร้อมกราฟเปรียบเทียบและมุมมอง Google Sheet",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Thai:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#f6f8f7] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
