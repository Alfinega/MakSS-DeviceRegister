"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div><h1>This page can&apos;t be shown</h1><p>Your account may not be allowed to open it, or something went wrong. Nothing was changed.</p><p className="actions"><button className="btn" onClick={reset}>Try again</button><a className="btn plain" href="/">Go to Today</a></p></div>;
}
