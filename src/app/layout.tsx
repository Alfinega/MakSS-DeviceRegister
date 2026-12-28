import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Device Register", template: "%s · Device Register" }, description: "Makindye Secondary School device register", icons: { icon: "/badge.png" } };
export const dynamic = "force-dynamic";

export default function Root({ children }: { children: ReactNode }) {
  return <html lang="en-GB"><body>{children}</body></html>;
}
