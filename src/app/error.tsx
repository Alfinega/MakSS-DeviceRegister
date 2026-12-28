"use client";

/** For the pages outside the menu, such as signing in. Most often the database can't be reached. */
export default function DoorError({ reset }: { reset: () => void }) {
  return <main className="door"><div className="door-card"><h1>The register can&apos;t open just now</h1><p>Nothing is lost. Try again in a minute. If it goes on, use the printed register and tell the Digital Manager.</p><button type="button" className="btn" onClick={reset}>Try again</button></div></main>;
}
