"use client";
import { createContext, useActionState, useContext, useId, type ReactNode } from "react";
import type { State } from "@/lib/state";

const Ctx = createContext<State>({});
type Action = (state: State, form: FormData) => Promise<State>;

export function ActionForm({ action, submit, children, tone, hidden, className }: {
  action: Action; submit: string; children?: ReactNode; tone?: "plain" | "danger"; hidden?: Record<string, string>; className?: string;
}) {
  const [state, send, busy] = useActionState(action, {});
  return (
    <Ctx value={state}>
      <form action={send} className={`form ${className ?? ""}`} noValidate>
        {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {state.error && <p className="note bad" role="alert">{state.error}</p>}
        {state.ok && <p className="note good" role="status">{state.ok}</p>}
        {state.secret && <p className="secret"><span>Temporary password. Write it down now, because it isn&apos;t shown again.</span><code>{state.secret}</code></p>}
        {children}
        <button className={`btn ${tone ?? ""}`} disabled={busy}>{busy ? "Saving…" : submit}</button>
      </form>
    </Ctx>
  );
}

type Base = { name: string; label: string; help?: string; value?: string | null; required?: boolean };
function useField({ name, value }: Pick<Base, "name" | "value">) {
  const state = useContext(Ctx);
  const id = useId();
  const kept = state.values ? (state.values[name] ?? "") : (value ?? "");
  return { id, kept, bad: state.field === name };
}
function Wrap({ id, label, help, required, bad, children }: Base & { id: string; bad: boolean; children: ReactNode }) {
  return (
    <div className={`field ${bad ? "is-bad" : ""}`}>
      <label htmlFor={id}>{label}{!required && <span className="opt"> optional</span>}</label>
      {help && <p className="help" id={`${id}h`}>{help}</p>}
      {children}
    </div>
  );
}
export function Field({ type = "text", list, options, placeholder, autoFocus, accept, ...p }: Base & {
  type?: string; list?: boolean; options?: { value: string; label: string }[]; placeholder?: string; autoFocus?: boolean; accept?: string;
}) {
  const { id, kept, bad } = useField(p);
  return (
    <Wrap {...p} id={id} bad={bad}>
      <input id={id} name={p.name} type={type} key={kept} defaultValue={type === "file" || type === "password" ? undefined : kept} placeholder={placeholder} accept={accept} autoFocus={autoFocus}
        aria-invalid={bad || undefined} aria-describedby={p.help ? `${id}h` : undefined} list={options ? `${id}l` : undefined} autoComplete={type === "password" ? undefined : "off"} />
      {options && <datalist id={`${id}l`}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</datalist>}
    </Wrap>
  );
}
export function Area({ rows = 3, ...p }: Base & { rows?: number }) {
  const { id, kept, bad } = useField(p);
  return <Wrap {...p} id={id} bad={bad}><textarea id={id} name={p.name} key={kept} rows={rows} defaultValue={kept} aria-invalid={bad || undefined} aria-describedby={p.help ? `${id}h` : undefined} /></Wrap>;
}
export function Select({ options, empty = "Choose", ...p }: Base & { options: { value: string; label: string }[]; empty?: string | null }) {
  const { id, kept, bad } = useField(p);
  return (
    <Wrap {...p} id={id} bad={bad}>
      <select id={id} name={p.name} key={kept} defaultValue={kept} aria-invalid={bad || undefined} aria-describedby={p.help ? `${id}h` : undefined}>
        {empty !== null && <option value="">{empty}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Wrap>
  );
}
export function Check({ name, label, value }: { name: string; label: string; value?: boolean }) {
  const { id, kept } = useField({ name, value: value ? "on" : "" });
  return <label className="check" htmlFor={id}><input id={id} type="checkbox" name={name} key={kept} defaultChecked={kept === "on"} /> {label}</label>;
}
