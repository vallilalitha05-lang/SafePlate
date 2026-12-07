/** A joined `stores(name)` relation; Supabase returns an object for a to-one join. */
export type StoreRelation = { name: string } | { name: string }[] | null | undefined;

export function storeNameOf(stores: StoreRelation, fallback = "Your store") {
  if (!stores) return fallback;
  return (Array.isArray(stores) ? stores[0]?.name : stores.name) ?? fallback;
}

/**
 * AC3.4 — Link account to store: the store an owner chose to view. Anything
 * that is not one of their own linked stores means "all stores".
 */
export function resolveSelectedStore(requested: string | string[] | null | undefined, stores: readonly { id: string }[]): string | undefined {
  const id = Array.isArray(requested) ? requested[0] : requested;
  return id && stores.some((store) => store.id === id) ? id : undefined;
}

/** AC3.4 — Only the selected store's records, or every record when none is selected. */
export function forStore<T extends { store_id: string }>(records: readonly T[], storeId: string | undefined): T[] {
  return storeId ? records.filter((record) => record.store_id === storeId) : [...records];
}
