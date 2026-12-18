"use client";
import Brand from "./Brand";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { useQuery, useConvexConnectionState } from "convex/react";
import { api } from "../convex/_generated/api";
import type { ReactNode } from "react";
export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname(),
    me = useQuery(api.users.me),
    connection = useConvexConnectionState();
  const links = [
    ["tools", "All tools"],
    ["my-listings", "My listings"],
    ["my-requests", "My requests"],
    ["incoming-requests", "Incoming requests"],
  ];
  if (me?.isAdmin) links.push(["admin", "Admin"]);
  return (
    <>
      <header>
        <Brand />
        <UserButton />
      </header>
      <nav aria-label="Workspace">
        {links.map(([route, title]) => (
          <Link
            key={route}
            href={"/" + route}
            aria-current={path === "/" + route ? "page" : undefined}
          >
            {title}
          </Link>
        ))}
      </nav>
      <main>
        {!connection.isWebSocketConnected && (
          <p role="alert">Reconnecting… Availability may have changed.</p>
        )}
        {children}
      </main>
    </>
  );
}
