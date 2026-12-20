import Shell from "../../components/Shell";
import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { Session } from "../../components/providers/Session";
import type { ReactNode } from "react";
export default async function Protected({ children }: { children: ReactNode }) {
  await auth.protect();
  return (
    <ClerkProvider dynamic>
      <Session>
        <Shell>{children}</Shell>
      </Session>
    </ClerkProvider>
  );
}
