import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Autonomous Multi-Tenant Corporate Compliance & Contract Auditor",
  description: "AI-driven multi-tenant legal contract and regulatory compliance audit platform with strict namespace isolation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
