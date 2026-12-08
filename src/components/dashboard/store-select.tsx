"use client";

import { useRouter } from "next/navigation";
import { Store } from "lucide-react";

/** AC3.4: a compact store filter for owners with several linked stores. */
export function StoreSelect({ stores, selectedStoreId, view }: { stores: { id: string; name: string }[]; selectedStoreId?: string; view: string }) {
  const router = useRouter();
  const hrefFor = (storeId: string) => {
    const params = new URLSearchParams();
    if (view !== "today") params.set("view", view);
    if (storeId) params.set("store", storeId);
    const query = params.toString();
    return `/owner${query ? `?${query}` : ""}`;
  };
  return <label className="inline-flex h-10 items-center gap-2 rounded-lg border bg-card pl-3 pr-1 text-sm shadow-[0_1px_2px_rgba(16,24,20,0.04)]">
    <Store className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
    <span className="sr-only">Choose a store</span>
    <select value={selectedStoreId ?? ""} onChange={(event) => router.push(hrefFor(event.target.value))} className="h-9 cursor-pointer rounded-md bg-transparent pr-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <option value="">All stores ({stores.length})</option>
      {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
    </select>
  </label>;
}
