import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { PrintButton } from "@/components/nav";
import { className, deviceName, Facts, Page } from "@/components/ui";
import { pool } from "@/lib/db";
import { getDevice } from "@/lib/services/devices";
import { placeRule } from "@/lib/services/core";
import { listPlaces } from "@/lib/services/storage";
import { getSettings, showSetting } from "@/lib/settings";
import { me } from "@/lib/session";
import { showDate } from "@/lib/time";

export const metadata: Metadata = { title: "Label and slip" };
/** The label carries the tag only (D-008). The slip goes home with the parent. */
export default async function Slip({ params }: PageProps<"/devices/[id]/slip">) {
  const actor = await me();
  const { id } = await params;
  const d = /^[0-9a-f-]{36}$/.test(id) ? await getDevice(actor, id) : undefined;
  if (!d?.tag) notFound();
  const s = await getSettings(pool);
  const places = (await listPlaces()).filter((p) => placeRule(p, s) === "permitted").map((p) => p.name);
  const qr = await QRCode.toDataURL(d.tag, { margin: 0, width: 240, errorCorrectionLevel: "M" });
  const area = s.storage_area ? String(s.storage_area) : "the storage area";
  const hours = [s.hand_in_by && `hand it in by ${s.hand_in_by}`, s.due_back_by && `bring it back from use by ${s.due_back_by}`, s.collect_from && `collect it from ${s.collect_from}`].filter(Boolean);
  return (
    <Page title="Label and slip" actions={<PrintButton />} lead={<span className="no-print">Stick the label on the device. Give the slip to the parent.</span>}>
      <div className="label"><img src={qr} alt="" width={84} height={84} /><div><strong>{d.tag}</strong><span>Makindye Secondary School</span><span>If found, return to the school office</span></div></div>
      {d.kind === "learner" && (
        <article className="slip">
          <header><img src="/badge.png" alt="" width={56} height={58} /><div><h2>Device registration slip</h2><p>Makindye Secondary School{s.policy_approved ? "" : ". No approved devices policy is recorded yet."}</p></div></header>
          <Facts items={[["Tag", d.tag], ["Learner", d.learner_name], ["Class", className(d)], ["Device", `${d.type_label}, ${deviceName(d)}`], ["Serial number", d.serial ?? d.identifying_mark], ["Registered on", showDate(d.decided_at)]]} />
          <ul>
            <li>Keep the device in {area} whenever it isn&apos;t in use{hours.length ? `: ${hours.join(", ")}` : ""}.</li>
            <li>Use it for learning, in these places only: {places.join(", ")}. Never in a dormitory.</li>
            <li>No phone, SIM card, router, headphones or earphones may come with it.</li>
            <li>Never take it into an examination room.</li>
            <li>Leave the label on. Tell the school at once if the device is lost, sold or changed.</li>
          </ul>
          <p><b>Responsibility while it is in storage:</b> {s.liability ? showSetting("liability", s.liability) : "the school hasn't decided this yet. Ask the office before you leave a valuable device."}</p>
          <p className="sign"><span>Parent&apos;s signature</span><span>For the school</span><span>Date</span></p>
        </article>
      )}
    </Page>
  );
}
