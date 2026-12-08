"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ListFilters, NoMatches } from "@/components/dashboard/list-filters";
import { filterStores, storeMatchesStatus, type StoreStatusFilter } from "@/lib/filters";

type DirectoryStore = { id: string; name: string; address: string | null; license_number?: string | null; operating_status?: string; linked?: boolean };

/** Every store, linking to its full inspection history, with search and status filters. */
export function StoreDirectory({ stores }: { stores: DirectoryStore[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StoreStatusFilter>("all");
  const shown = filterStores(stores, query, status);
  const count = (value: StoreStatusFilter) => stores.filter((store) => storeMatchesStatus(store, value)).length;
  const clear = () => { setQuery(""); setStatus("all"); };

  return <Card>
    <CardHeader><CardTitle className="flex items-center gap-2"><History className="h-5 w-5 text-primary" />Store history</CardTitle><CardDescription>Review any store&apos;s past inspections, violations and trends before a new inspection.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {stores.length === 0
        ? <p className="text-sm text-muted-foreground">No stores have been linked yet.</p>
        : <>
          <ListFilters id="store-directory" query={query} onQueryChange={setQuery} searchLabel="Search stores" placeholder="Search by store name, licence number or address" statusLabel="Filter stores by status"
            options={[
              { value: "all", label: "All", count: count("all") },
              { value: "active", label: "Active", count: count("active") },
              { value: "suspended", label: "Suspended", count: count("suspended") },
              { value: "unlinked", label: "Not linked", count: count("unlinked") },
            ]}
            value={status} onValueChange={setStatus} shown={shown.length} total={stores.length} noun={["store", "stores"]} />
          {shown.length === 0
            ? <NoMatches what="stores" onClear={clear} />
            : <ul className="divide-y rounded-lg border bg-background">{shown.map((store) => <li key={store.id}>
                <Link href={`/inspector/stores/${store.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/60">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 font-medium">{store.name}{store.operating_status === "suspended" && <Badge variant="destructive">Suspended</Badge>}{store.linked === false && <Badge variant="secondary">Not linked</Badge>}</span>
                    {store.license_number && <span className="block text-xs text-muted-foreground">Licence {store.license_number}</span>}
                    {store.address && <span className="block truncate text-sm text-muted-foreground">{store.address}</span>}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary">View history<ArrowRight className="h-4 w-4" /></span>
                </Link>
              </li>)}</ul>}
        </>}
    </CardContent>
  </Card>;
}
