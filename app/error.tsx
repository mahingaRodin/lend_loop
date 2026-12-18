"use client";
import Link from "next/link";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>We couldn’t load this page</h1>
      <p role="alert">Check your connection and try again.</p>
      <button onClick={reset}>Try again</button> <Link href="/">Home</Link>
    </main>
  );
}
