import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "./auth-context";

export const metadata: Metadata = {
  title: "PestScan AI | ระบบตรวจสอบแมลงศัตรูพืช",
  description: "ระบบวิเคราะห์และตรวจสอบแมลงศัตรูพืชในโรงงานด้วย AI",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
