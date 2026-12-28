import type { Metadata } from "next";
import { addLearner } from "../../../actions";
import { ActionForm } from "@/components/form";
import { LearnerFields } from "@/components/learner-fields";
import { Card, Page } from "@/components/ui";
import { me } from "@/lib/session";

export const metadata: Metadata = { title: "Add a learner" };
export default async function NewLearner() {
  await me("learner.edit");
  return <Page title="Add a learner" lead="Don't add health, religion or age. Registration doesn't need them."><Card><ActionForm action={addLearner} submit="Add learner" className="two"><LearnerFields /></ActionForm></Card></Page>;
}
