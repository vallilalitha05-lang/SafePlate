import type { ReactNode } from "react";
import { getViewer } from "@/lib/auth";
import { isDemoEmail } from "@/lib/demo";
import { loadOwnerShell } from "@/lib/shell-data";
import { AppShell } from "@/components/dashboard/app-shell";
import { OwnerNotifications } from "@/components/dashboard/owner-notifications";

/** Keeps the sidebar and notifications in place on every store-owner page. */
export default async function OwnerLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (viewer.role !== "store_owner") return children; // the page redirects
  const { nav, notifications } = await loadOwnerShell();
  return <AppShell role={viewer.role} name={viewer.full_name} demo={isDemoEmail(viewer.email)} nav={nav} notificationCount={notifications.length} notifications={<OwnerNotifications notifications={notifications} />}>{children}</AppShell>;
}
