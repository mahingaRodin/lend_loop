"use client";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import { categories, conditions, listing, booking } from "../convex/lib/domain";
import { label } from "./labels";
import { Action, Empty } from "./Actions";
import { useState } from "react";
type Listing = FunctionReturnType<typeof api.tools.myListings>[number];
function Editor({ tool }: { tool?: Listing }) {
  const create = useMutation(api.tools.create),
    update = useMutation(api.tools.update);
  return (
    <Action
      title={tool ? "Edit" : "List a tool"}
      secondary={!!tool}
      submit="Save listing"
      success="Listing saved."
      run={(data) => {
        const fields = listing({
          name: data.get("name"),
          category: data.get("category"),
          condition: data.get("condition"),
          shortDescription: data.get("description"),
        });
        return tool
          ? update({ toolId: tool.toolId, ...fields })
          : create(fields);
      }}
    >
      <p>Tool names appear publicly. Leave out contact details.</p>
      <label>
        Name
        <input name="name" required maxLength={80} defaultValue={tool?.name} />
      </label>
      <label>
        Category
        <select name="category" defaultValue={tool?.category}>
          {categories.map((x) => (
            <option key={x} value={x}>
              {label(x)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Condition
        <select name="condition" defaultValue={tool?.condition ?? "good"}>
          {conditions.map((x) => (
            <option key={x} value={x}>
              {label(x)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Short description
        <textarea
          name="description"
          required
          maxLength={280}
          defaultValue={tool?.shortDescription}
        />
      </label>
    </Action>
  );
}
export function Listings() {
  const rows = useQuery(api.tools.myListings),
    archive = useMutation(api.tools.archive);
  return (
    <>
      <div className="heading">
        <h1>My listings</h1>
        <Editor />
      </div>
      {!rows?.length && (
        <Empty
          loaded={!!rows}
          text="Your tools will appear here. List one to get started."
        />
      )}
      <div className="grid">
        {rows?.map((t) => (
          <article key={t.toolId}>
            <small>
              {label(t.category)} · {label(t.condition)}
            </small>
            <h2>{t.name}</h2>
            <p>{t.shortDescription}</p>
            {t.archived ? (
              <strong>Archived</strong>
            ) : (
              <div className="actions">
                <Editor tool={t} />
                <Action
                  title="Archive"
                  secondary
                  submit="Archive listing"
                  conflict="All approved loans must be returned before you can archive."
                  run={() => archive({ toolId: t.toolId })}
                >
                  <p>
                    Hide {t.name} from discovery? You can still decline pending
                    requests. Loan history stays visible.
                  </p>
                </Action>
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
export function Catalogue() {
  const [filter, setFilter] = useState<(typeof categories)[number]>();
  const rows = useQuery(api.tools.listAvailableForMembers, {
      category: filter,
    }),
    request = useMutation(api.loans.request);
  return (
    <>
      <div className="heading">
        <h1>All tools</h1>
        <label>
          Category
          <select
            onChange={(e) =>
              setFilter(categories.find((x) => x === e.target.value))
            }
          >
            <option value="">All categories</option>
            {categories.map((x) => (
              <option key={x} value={x}>
                {label(x)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!rows?.length && <Empty loaded={!!rows} text="No matching tools yet." />}
      <div className="grid">
        {rows?.map((t) => (
          <article key={t.toolId}>
            <small>
              {label(t.category)} · {label(t.condition)}
            </small>
            <h2>{t.name}</h2>
            {t.trustedLender && (
              <strong className="badge">Trusted Lender</strong>
            )}
            <p>{t.shortDescription}</p>
            <p>{t.available ? "Available today" : "Unavailable today"}</p>
            {t.isMine ? (
              <strong>Your listing</strong>
            ) : (
              <Action
                title="Request dates"
                submit="Send request"
                success="Request sent. See My requests."
                conflict="You already requested these dates."
                run={(data) => {
                  const startDate = String(data.get("start")),
                    endDate = String(data.get("end"));
                  booking(startDate, endDate, Date.now());
                  return request({ toolId: t.toolId, startDate, endDate });
                }}
              >
                <h3>{t.name}</h3>
                <p>
                  Both days count in UTC. Choose up to 30 days within the next
                  180 days. The lender confirms availability.
                </p>
                <label>
                  Start date
                  <input required name="start" type="date" />
                </label>
                <label>
                  End date
                  <input required name="end" type="date" />
                </label>
              </Action>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
