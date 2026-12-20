import Link from "next/link";
import { ClerkProvider, SignIn } from "@clerk/nextjs";
import Brand from "../../../../components/Brand";
export const dynamic = "force-dynamic";
export default function Account() {
  return (
    <>
      <header>
        <Brand />
      </header>
      <main className="account">
        {process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
        process.env.CLERK_SECRET_KEY &&
        process.env.CLERK_JWT_ISSUER_DOMAIN ? (
          <ClerkProvider dynamic signInUrl="/sign-in" signUpUrl="/sign-up">
            <SignIn fallbackRedirectUrl="/tools" />
          </ClerkProvider>
        ) : (
          <div className="empty">
            <h2>Sign-in isn’t available yet</h2>
            <p>This installation needs Clerk configuration.</p>
            <Link href="/">Return to the catalogue</Link>
          </div>
        )}
      </main>
    </>
  );
}
