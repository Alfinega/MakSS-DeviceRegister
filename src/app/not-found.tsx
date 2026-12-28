import Link from "next/link";
export default function NotFound() {
  return <main className="door"><div className="door-card"><h1>Not found</h1><p>There is nothing at this address.</p><Link className="btn" href="/">Go to Today</Link></div></main>;
}
