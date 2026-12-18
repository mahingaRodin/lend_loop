import "./globals.css";
import type { ReactNode } from "react";
// Every HTML response must render with the request's CSP nonce.
export const dynamic = "force-dynamic";
export const metadata = { title: "LendLoop" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
