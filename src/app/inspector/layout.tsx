import type { ReactNode } from "react";
import { getViewer } from "@/lib/auth";
import { isDemoEmail } from "@/lib/demo";
import { loadInspectorShell } from "@/lib/shell-data";
import { AppShell } from "@/components/dashboard/app-shell";
import { InspectorNotifications } from "@/components/dashboard/inspector-notifications";

/** Keeps the sidebar and notifications in place on every inspector page. */
export default async function InspectorLayout({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (viewer.role !== "inspector") return children; // the page redirects
  const { nav, notifications } = await loadInspectorShell();
  return <AppShell role={viewer.role} name={viewer.full_name} demo={isDemoEmail(viewer.email)} nav={nav} notificationCount={notifications.length} notifications={<InspectorNotifications notifications={notifications} />}>{children}</AppShell>;
}
