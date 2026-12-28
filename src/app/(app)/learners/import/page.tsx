import type { Metadata } from "next";
import { importLearners } from "../../../actions";
import { ActionForm, Field } from "@/components/form";
import { Card, Page } from "@/components/ui";
import { IMPORT_COLUMNS } from "@/lib/services/learners";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "Import learners" };
export default async function Import() {
  await me("learner.edit");
  return (
    <Page title="Import learners" lead="Add a whole class list from one Excel workbook.">
      <Card>
        <ol><li><a href="/api/template">Download the empty workbook</a>.</li><li>Fill one row for each learner: {IMPORT_COLUMNS.join(", ")}.</li><li>Choose the file and import it.</li></ol>
        <p className="small">If any row has a mistake, nobody is added, and you are told which rows to fix.</p>
        <ActionForm action={importLearners} submit="Import"><Field name="file" type="file" label="Excel workbook" required accept=".xlsx" /></ActionForm>
      </Card>
    </Page>
  );
}
