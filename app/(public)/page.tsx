import Link from "next/link";
import Brand from "../../components/Brand";
import PublicTools from "../../components/PublicTools";
export default function Home() {
  return (
    <>
      <header>
        <Brand />
        <Link className="jump" href="#available">
          Available tools ↓
        </Link>
      </header>
      <main>
        <section className="hero">
          <div>
            <small>Neighborhood tool lending</small>
            <h1>
              Borrow what you need.
              <br />
              <em>Lend what you don&apos;t.</em>
            </h1>
            <p>Find a tool nearby or put yours to work for a neighbor.</p>
            <Link className="button" href="/sign-in">
              Sign in to lend or borrow <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="art" aria-hidden="true" />
        </section>
        <section id="available">
          <h2>Available today</h2>
          <PublicTools />
        </section>
      </main>
    </>
  );
}
