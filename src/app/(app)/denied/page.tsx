import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/ui";
import { ROLES } from "@/lib/permissions";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "Not open to you" };
export default async function Denied() {
  const actor = await me();
  return <Page title="This page isn't open to you" lead={`You are signed in as ${ROLES[actor.role]}. If your work needs this page, ask the Digital Manager.`}><p className="actions"><Link className="btn" href="/">Go to Today</Link></p></Page>;
}
