import writeExcelFile from "write-excel-file/node";
import { IMPORT_COLUMNS } from "@/lib/services/learners";
import { session } from "@/lib/session";

export async function GET() {
  if (!(await session())) return new Response("Sign in first.", { status: 401 });
  const data = await writeExcelFile([IMPORT_COLUMNS.map((value) => ({ value, type: String, fontWeight: "bold" as const }))], { columns: IMPORT_COLUMNS.map(() => ({ width: 22 })) }).toBuffer();
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="learners.xlsx"' } });
}
