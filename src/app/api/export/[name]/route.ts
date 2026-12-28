import { RuleError } from "@/lib/errors";
import { EXPORTS, exportTable, type ExportName } from "@/lib/services/reports";
import { session } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/api/export/[name]">) {
  const s = await session();
  if (!s || s.mustChange) return new Response("Sign in first.", { status: 401 });
  const { name } = await params;
  if (!Object.hasOwn(EXPORTS, name)) return new Response("There is no such workbook.", { status: 404 });
  try {
    const { file, data } = await exportTable(s.actor, name as ExportName);
    return new Response(new Uint8Array(data), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof RuleError) return new Response(e.message, { status: 403 });
    throw e;
  }
}
