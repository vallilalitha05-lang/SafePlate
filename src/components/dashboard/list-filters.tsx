"use client";

import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

export type FilterOption<T extends string> = { value: T; label: string; count?: number };

/** A search box plus a row of status buttons, shared by the store and ticket lists. */
export function ListFilters<T extends string>({
  id,
  query,
  onQueryChange,
  placeholder,
  searchLabel,
  options,
  value,
  onValueChange,
  statusLabel,
  shown,
  total,
  noun,
}: {
  id: string;
  query: string;
  onQueryChange: (query: string) => void;
  placeholder: string;
  searchLabel: string;
  options?: FilterOption<T>[];
  value?: T;
  onValueChange?: (value: T) => void;
  statusLabel?: string;
  shown: number;
  total: number;
  noun: [singular: string, plural: string];
}) {
  const filtered = shown !== total;
  return <div className="space-y-3">
    <div className="relative">
      <label htmlFor={`${id}-search`} className="sr-only">{searchLabel}</label>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input id={`${id}-search`} type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder={placeholder} className="pl-9 pr-9" autoComplete="off" />
      {query && <button type="button" onClick={() => onQueryChange("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>}
    </div>
    {options && value && onValueChange && <div role="group" aria-label={statusLabel} className="flex flex-wrap gap-2">
      {options.map((option) => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onValueChange(option.value)} className={`rounded-full border px-3 py-1 text-sm ${value === option.value ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}>
        {option.label}{option.count !== undefined && <>{" "}<span className="opacity-75">({option.count})</span></>}
      </button>)}
    </div>}
    <p aria-live="polite" className="text-sm text-muted-foreground">
      {filtered ? `Showing ${shown} of ${total} ${total === 1 ? noun[0] : noun[1]}` : `${total} ${total === 1 ? noun[0] : noun[1]}`}
    </p>
  </div>;
}

/** Shown when filters hide every item. */
export function NoMatches({ onClear, what }: { onClear: () => void; what: string }) {
  return <div className="rounded-lg border border-dashed bg-muted/40 p-6 text-sm text-muted-foreground">
    No {what} match your search and filters. <button type="button" onClick={onClear} className="font-medium text-primary underline-offset-4 hover:underline">Clear filters</button>
  </div>;
}
