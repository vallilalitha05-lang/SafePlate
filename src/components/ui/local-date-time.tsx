"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Formats a timestamp in the viewer's own timezone. The server and the first
 * client render use UTC so they match; right after hydration the component
 * renders again in the viewer's timezone (previously the UTC text stayed on a
 * full page load, because hydration keeps server text).
 */
export function LocalDateTime({ value, dateOnly = false }: { value: string; dateOnly?: boolean }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  const date = new Date(value);
  const timeZone = inBrowser ? undefined : "UTC";
  const text = dateOnly
    ? date.toLocaleDateString(undefined, { dateStyle: "medium", timeZone })
    : date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone });
  return <time dateTime={value} suppressHydrationWarning>{text}</time>;
}
