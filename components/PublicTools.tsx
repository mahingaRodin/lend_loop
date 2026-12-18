"use client";
import { ConvexProvider, ConvexReactClient, useQuery } from "convex/react";
import { useState, useEffect } from "react";
import { api } from "../convex/_generated/api";
import { label } from "./labels";
function Rows() {
  const tools = useQuery(api.tools.listPublicAvailable);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 9000);
    return () => clearTimeout(timer);
  }, []);
  if (!tools)
    return slow ? <Retry /> : <p role="status">Checking availability…</p>;
  if (!tools.length)
    return (
      <div className="empty">
        <strong>No tools available today</strong>
        <p>Check back later or sign in to list a tool for your neighbors.</p>
      </div>
    );
  return (
    <ul className="catalog">
      {tools.map(({ name, category }, i) => (
        <li key={i}>
          <strong>{name}</strong>
          <span>{label(category)}</span>
        </li>
      ))}
    </ul>
  );
}
function Retry() {
  return (
    <p role="alert">
      The catalogue is unavailable.{" "}
      <button onClick={() => location.reload()}>Try again</button>
    </p>
  );
}
const url = process.env.NEXT_PUBLIC_CONVEX_URL;
export default function PublicTools() {
  const [client] = useState(() => (url ? new ConvexReactClient(url) : null));
  return client ? (
    <ConvexProvider client={client}>
      <Rows />
    </ConvexProvider>
  ) : (
    <Retry />
  );
}
