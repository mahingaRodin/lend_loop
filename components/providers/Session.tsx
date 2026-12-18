"use client";
import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient, useConvexAuth, useMutation } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
type Props = { children: ReactNode };
export function Session({ children }: Props) {
  const { userId, sessionId, isLoaded } = useAuth();
  if (!isLoaded) return <p role="status">Checking session…</p>;
  if (!userId || !sessionId || !process.env.NEXT_PUBLIC_CONVEX_URL)
    return <p role="alert">Session unavailable. Please sign in again.</p>;
  return (
    <Connection
      key={sessionId + ":" + userId}
      url={process.env.NEXT_PUBLIC_CONVEX_URL}
    >
      {children}
    </Connection>
  );
}
function Connection({ children, url }: Props & { url: string }) {
  const [client] = useState(() => new ConvexReactClient(url));
  const closing = useRef<number | undefined>(undefined);
  useEffect(() => {
    // A Strict Mode remount reuses the same client before the next task.
    window.clearTimeout(closing.current);
    return () => {
      closing.current = window.setTimeout(() => {
        void client.close();
      }, 0);
    };
  }, [client]);
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <Provision>{children}</Provision>
    </ConvexProviderWithClerk>
  );
}
function Provision({ children }: Props) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const provision = useMutation(api.users.provision);
  const [state, setState] = useState("waiting");
  useEffect(() => {
    let active = true;
    if (isAuthenticated)
      void provision({}).then(
        () => {
          if (active) setState("ready");
        },
        () => {
          if (active) setState("error");
        },
      );
    return () => {
      active = false;
    };
  }, [isAuthenticated, provision]);
  if (!isLoading && (!isAuthenticated || state === "error"))
    return (
      <p role="alert">
        Unable to verify this account.{" "}
        <button onClick={() => location.reload()}>Retry</button>
      </p>
    );
  return isLoading || state !== "ready" ? (
    <p role="status">Preparing your account…</p>
  ) : (
    children
  );
}
