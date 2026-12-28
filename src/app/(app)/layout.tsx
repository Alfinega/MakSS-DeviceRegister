import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "../actions";
import { NavLink } from "@/components/nav";
import { can, ROLES, type Action } from "@/lib/permissions";
import { me } from "@/lib/session";

const NAV: [string, string, Action | Action[]][] = [
  ["/", "Today", "device.lookup"],
  ["/desk", "Storage desk", "storage.move"],
  ["/devices", "Learner devices", "register.view"],
  ["/devices/new", "New application", "device.apply"],
  ["/equipment", "School equipment", "register.view"],
  ["/requests", "Use elsewhere", "request.create"],
  ["/cases", "Cases", "incident.create"],
  ["/held", "Held items", "held.create"],
  ["/learners", "Learners", "register.view"],
  ["/reports", "Reports", "report.view"],
  ["/settings", "School decisions", "settings.edit"],
  ["/staff", "Staff accounts", "staff.edit"],
  ["/audit", "Activity log", "audit.view"],
];
export default async function Shell({ children }: { children: ReactNode }) {
  const actor = await me();
  const links = NAV.filter(([, , a]) => (Array.isArray(a) ? a : [a]).some((x) => can(actor, x)));
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to the page</a>
      <aside className="side">
        <Link href="/" className="brand"><img src="/badge.png" alt="" width={38} height={40} /><span>Device Register<small>Makindye Secondary School</small></span></Link>
        <nav aria-label="Main">{links.map(([href, label]) => <NavLink key={href} href={href}>{label}</NavLink>)}</nav>
        <div className="who"><strong>{actor.name}</strong><span>{ROLES[actor.role]}</span><Link href="/password">Change password</Link><form action={signOut}><button className="linkish">Sign out</button></form></div>
      </aside>
      <main id="main">{children}</main>
    </div>
  );
}
