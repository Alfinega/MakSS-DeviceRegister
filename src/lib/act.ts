import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { RuleError } from "./errors";
import type { Actor } from "./permissions";
import { formValues } from "./schemas";
import { me } from "./session";
import type { State } from "./state";

/**
 * Runs one action for the signed-in person. A broken rule comes back as words beside the form, with what was typed still there.
 * Anything unexpected is logged without the form's contents, because they can be a child's details.
 */
export async function run(form: FormData, work: (actor: Actor, values: Record<string, string>) => Promise<State | void>): Promise<State> {
  const actor = await me();
  const values = formValues(form);
  try {
    const done = (await work(actor, values)) ?? {};
    revalidatePath("/", "layout");
    return done;
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ZodError) return { error: e.issues[0]!.message, field: String(e.issues[0]!.path[0] ?? ""), values };
    if (e instanceof RuleError) return { error: e.message, field: e.field, values };
    console.error("action failed:", (e as Error).name, (e as { code?: string }).code ?? "", (e as Error).stack?.split("\n").slice(1, 4).join("\n"));
    return { error: "Something went wrong and nothing was saved. Try again, and tell the Digital Manager if it happens twice.", values };
  }
}
