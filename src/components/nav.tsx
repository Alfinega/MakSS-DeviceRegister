"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const here = href === "/" ? path === "/" : href === "/devices" ? path.startsWith("/devices") && path !== "/devices/new" : path.startsWith(href);
  return <Link href={href} aria-current={here ? "page" : undefined}>{children}</Link>;
}
export function PrintButton({ children = "Print" }: { children?: ReactNode }) {
  return <button type="button" className="btn plain no-print" onClick={() => window.print()}>{children}</button>;
}
