import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ChronoCode",
  description: "Smart health monitoring and analysis for software codebases",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
