"use client";
import { useState, useRef, type ReactNode, type FormEvent } from "react";
import { ConvexError } from "convex/values";
export function Action({
  title,
  children,
  submit,
  run,
  conflict,
  success,
  secondary = false,
}: {
  title: string;
  children: ReactNode;
  submit: string;
  run: (data: FormData) => Promise<unknown>;
  conflict?: string;
  success?: string;
  secondary?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await run(new FormData(e.currentTarget));
      ref.current?.close();
      setDone(success ?? "Saved.");
    } catch (e) {
      const code = e instanceof ConvexError ? e.data : null;
      setError(
        code === "CONFLICT" && conflict
          ? conflict
          : code === "INVALID_INPUT"
            ? "Check the fields and date limits."
            : code === "INVALID_TRANSITION"
              ? "This request has already changed. Close to see its current status."
              : "Unable to save. Check your connection and permissions.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="action">
      <button
        className={secondary ? "secondary" : ""}
        onClick={() => {
          setDone("");
          setError("");
          ref.current?.querySelector("form")?.reset();
          ref.current?.showModal();
        }}
      >
        {title}
      </button>
      <span role="status">{done}</span>
      <dialog
        aria-label={title}
        ref={ref}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form onSubmit={save}>
          <h2>{title}</h2>
          {children}
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              className="secondary"
              onClick={() => ref.current?.close()}
            >
              Close
            </button>
            <button disabled={busy}>{busy ? "Saving…" : submit}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
export function Empty({ loaded, text }: { loaded: boolean; text: string }) {
  return (
    <p className="empty" role="status">
      {loaded ? text : "Loading…"}
    </p>
  );
}
