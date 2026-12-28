import type { Metadata } from "next";
import { PrintButton } from "@/components/nav";
import { className, deviceName, Page, Table } from "@/components/ui";
import { audit } from "@/lib/audit";
import { pool } from "@/lib/db";
import { listDevices } from "@/lib/services/devices";
import { me } from "@/lib/session";
import { showDate, showDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Printed register" };
export default async function Register() {
  const actor = await me("export");
  const list = await listDevices(actor, { kind: "learner", status: "approved" }, 5000);
  await audit(pool, actor, { action: "register.opened_to_print", entity: "export", id: "register", detail: `${list.length} rows` });
  return (
    <Page title="Register of learner devices" lead={`Makindye Secondary School, printed ${showDateTime(new Date())} by ${actor.name}. ${list.length} approved devices.`} actions={<PrintButton />}>
      <Table head={["Tag", "Learner", "Class", "Device", "Serial number or mark", "Registered"]} empty="No approved device yet.">
        {list.map((d) => <tr key={d.id}><td>{d.tag}</td><td>{d.learner_name}</td><td>{className(d)}</td><td>{d.type_label}, {deviceName(d)}</td><td>{d.serial ?? d.identifying_mark}</td><td>{showDate(d.decided_at)}</td></tr>)}
      </Table>
    </Page>
  );
}
