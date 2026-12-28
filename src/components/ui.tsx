import Link from "next/link";
import type { ReactNode } from "react";
import type { DeviceRow } from "@/lib/services/core";

export function Tag({ children, href }: { children: string | null; href?: string }) {
  const body = <span className={`tag ${children ? "" : "none"}`}>{children ?? "No tag yet"}</span>;
  return href ? <Link href={href} prefetch={false} className="taglink">{body}</Link> : body;
}
const TONES: Record<string, string> = {
  pending: "wait", approved: "good", rejected: "bad", suspended: "bad", removed: "off", open: "wait", closed: "off", declined: "bad", cancelled: "off",
  storage: "good", in_use: "wait", held: "bad", missing: "bad", home: "off", on_site: "off", working: "good", faulty: "bad", under_repair: "wait", unusable: "bad",
};
const WORDS: Record<string, string> = {
  pending: "Waiting", approved: "Approved", rejected: "Rejected", suspended: "Suspended", removed: "Removed", open: "Open", closed: "Closed", declined: "Declined", cancelled: "Cancelled",
  storage: "In storage", in_use: "Out in use", held: "Held by the school", missing: "Missing", home: "At home", on_site: "On site", working: "Working", faulty: "Faulty", under_repair: "Being repaired", unusable: "Can't be used",
};
export const word = (s: string) => WORDS[s] ?? s;
export const Badge = ({ is }: { is: string }) => <span className={`badge ${TONES[is] ?? "off"}`}>{word(is)}</span>;
export const Level = ({ n }: { n: number | null }) => (n ? <span className={`level l${n}`}>Level {n}</span> : null);

export function Page({ title, lead, actions, children }: { title: ReactNode; lead?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="page-head"><div><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>
      {children}
    </>
  );
}
export const Card = ({ title, children, className }: { title?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`card ${className ?? ""}`}>{title && <h2>{title}</h2>}{children}</section>
);
export function Table({ head, children, empty }: { head: string[]; children: ReactNode[]; empty: ReactNode }) {
  if (!children.length) return <p className="empty">{empty}</p>;
  return <div className="table"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return <dl className="facts">{items.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
export const deviceName = (d: Pick<DeviceRow, "make" | "model">) => `${d.make} ${d.model}`;
export const className = (d: { class_level: string | null; stream?: string | null }) => [d.class_level, d.stream].filter(Boolean).join(" ");
export const options = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));
