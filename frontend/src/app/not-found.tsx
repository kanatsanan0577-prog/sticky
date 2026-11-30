import Link from "next/link";

export default function NotFound() {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "sans-serif" }}>
      <h2>404 - ไม่พบหน้าที่ต้องการ</h2>
      <p>ไม่พบหน้าที่คุณกำลังค้นหา</p>
      <Link href="/" style={{ color: "#1f7a4d", textDecoration: "underline", marginTop: "16px" }}>
        กลับสู่หน้าหลัก
      </Link>
    </div>
  );
}
