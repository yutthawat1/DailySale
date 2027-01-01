import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DailySale — ระบบเก็บยอดขายรายวันหลายสาขา",
    short_name: "DailySale",
    description:
      "ระบบบันทึกยอดขายรายวันหลายสาขา แบ่งตามผลัด เช้า บ่าย ดึก และรวมทั้งวัน พร้อมกราฟและตารางรายวัน",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f8f7",
    theme_color: "#059669",
    icons: [
      {
        src: "/app-icon.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/app-icon.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
