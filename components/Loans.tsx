"use client";
import { useMutation, useQuery, usePaginatedQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Action, Empty } from "./Actions";
import { label } from "./labels";
type Loan = FunctionReturnType<typeof api.loans.myRequests>[number];
function Activity({ loanId }: { loanId: Loan["loanId"] }) {
  const [open, setOpen] = useState(false);
  const events = useQuery(api.loans.activity, open ? { loanId } : "skip");
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Notification activity</summary>
      <p>Simulated delivery · UTC</p>
      {!events?.length ? (
        <Empty loaded={!!events} text="No activity recorded." />
      ) : (
        <ul>
          {events.map((e, i) => (
            <li key={i}>
              {e.type === "pending"
                ? "Request"
                : e.type === "overdue"
                  ? "Overdue reminder"
                  : label(e.type)}{" "}
              · {e.state === "mock_recorded" ? "Mock recorded" : label(e.state)}
              <br />
              <time>
                {new Date(e.timestamp)
                  .toISOString()
                  .slice(0, 16)
                  .replace("T", " ")}
              </time>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
function Card({
  loan,
  mode,
}: {
  loan: Loan;
  mode: "borrow" | "lend" | "admin";
}) {
  const approve = useMutation(api.loans.approve),
    decline = useMutation(api.loans.decline),
    cancel = useMutation(api.loans.cancel),
    returned = useMutation(api.loans.markReturned);
  const id = { loanId: loan.loanId };
  const description = (
    <p>
      {loan.toolName} · {loan.startDate} – {loan.endDate} UTC
    </p>
  );
  return (
    <article>
      <strong className={loan.overdue ? "warning badge" : "badge"}>
        {loan.overdue ? "Overdue" : label(loan.status)}
      </strong>
      <h2>{loan.toolName}</h2>
      <p>
        {loan.startDate} – {loan.endDate} UTC
      </p>
      {loan.status === "pending" && mode === "borrow" && (
        <Action
          secondary
          title="Cancel request"
          submit="Confirm cancellation"
          run={() => cancel(id)}
        >
          {description}
        </Action>
      )}
      {mode === "lend" && loan.status === "pending" && (
        <>
          {!loan.canApprove && (
            <p>
              Unavailable, archived or past the start date. Decline so the
              borrower can request new dates.
            </p>
          )}
          <div className="actions">
            {loan.canApprove && (
              <Action
                title="Approve"
                conflict="These dates are no longer available. Decline the request so the borrower can choose new dates."
                submit="Confirm approval"
                run={() => approve(id)}
              >
                {description}
              </Action>
            )}
            <Action
              title="Decline"
              secondary
              submit="Confirm decline"
              run={() => decline(id)}
            >
              {description}
            </Action>
          </div>
        </>
      )}
      {mode === "lend" && loan.canReturn && (
        <Action
          title="Mark returned"
          submit="Confirm return"
          run={() => returned(id)}
        >
          {description}
          <p>Confirm you have the tool back. This releases the reservation.</p>
        </Action>
      )}
      <Activity {...id} />
    </article>
  );
}
function List({
  rows,
  incoming = false,
}: {
  rows?: Loan[];
  incoming?: boolean;
}) {
  return (
    <>
      <h1>{incoming ? "Incoming requests" : "My requests"}</h1>
      <p>
        Bookings include the last day. Returns are due by the next midnight UTC.
      </p>
      {!rows?.length && (
        <Empty
          loaded={!!rows}
          text={
            incoming
              ? "No requests for your tools yet."
              : "You haven’t requested any tools yet."
          }
        />
      )}
      <div className="grid">
        {rows?.map((l) => (
          <Card key={l.loanId} loan={l} mode={incoming ? "lend" : "borrow"} />
        ))}
      </div>
    </>
  );
}
export function Incoming() {
  return <List incoming rows={useQuery(api.loans.incomingRequests)} />;
}
export function Requests() {
  return <List rows={useQuery(api.loans.myRequests)} />;
}
export function Admin() {
  const me = useQuery(api.users.me);
  return !me ? (
    <p role="status">Checking access…</p>
  ) : me.isAdmin ? (
    <Management />
  ) : (
    <p role="alert">Administrator access required.</p>
  );
}
function Management() {
  const tools = useQuery(api.admin.lenders);
  const { results, status, loadMore } = usePaginatedQuery(
    api.admin.listLoans,
    {},
    { initialNumItems: 20 },
  );
  const trust = useMutation(api.admin.setTrustedLender),
    archive = useMutation(api.admin.archiveListing);
  return (
    <>
      <h1>Admin</h1>
      <h2>Listings and lender trust</h2>
      {!tools?.length && <Empty loaded={!!tools} text="No listings." />}
      {tools?.map((t) => (
        <article className="heading" key={t.toolId}>
          <h3>
            {t.name}
            {t.archived ? " · Archived" : ""}
          </h3>
          <div className="actions">
            <Action
              secondary
              title={t.trusted ? "Revoke trust" : "Mark Trusted Lender"}
              submit="Confirm change"
              run={() => trust({ userId: t.userId, trusted: !t.trusted })}
            >
              <p>
                Change trust for the lender of {t.name}? This affects all their
                listings and is audited.
              </p>
            </Action>
            {!t.archived && (
              <Action
                secondary
                title="Archive"
                submit="Confirm archive"
                run={() => archive({ toolId: t.toolId })}
              >
                <p>
                  Remove {t.name} from discovery even with outstanding loans?
                  Returns remain possible. This action is audited.
                </p>
              </Action>
            )}
          </div>
        </article>
      ))}
      <h2>All loans</h2>
      {!results.length && (
        <Empty loaded={status !== "LoadingFirstPage"} text="No loans." />
      )}
      <div className="grid">
        {results.map((l) => (
          <Card loan={l} key={l.loanId} mode="admin" />
        ))}
      </div>
      {status === "CanLoadMore" && (
        <button onClick={() => loadMore(20)}>Load more</button>
      )}
    </>
  );
}
