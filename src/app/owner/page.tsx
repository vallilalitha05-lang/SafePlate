import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { OWNER_VIEWS, Workspace, type OwnerView } from "@/components/dashboard/workspace";
import type { FlaggedItem } from "@/lib/evidence";
import { forStore, resolveSelectedStore, storeNameOf, type StoreRelation } from "@/lib/stores";
import { notificationStore, type NotificationView, type OwnerNotification } from "@/lib/notifications";
import { toActiveSuspension, type SuspensionRow } from "@/lib/suspensions";
import { createClient } from "@/lib/supabase/server";
import { isDemoEmail } from "@/lib/demo";


type TicketRow = {
  id: string;
  store_id: string;
  status: string;
  flagged_items: FlaggedItem[];
  created_at: string;
  stores: StoreRelation;
};

export default async function OwnerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const viewer = await getViewer();
  if (viewer.role !== "store_owner") redirect("/inspector");

  const supabase = await createClient();
  const [{ data: stores }, { data: tickets }, { data: notifications }, { data: suspensionRows }] = await Promise.all([
    supabase.from("stores").select("id, name, address, license_number, operating_status").order("created_at", { ascending: true }),
    supabase.from("remediation_tickets").select("id, store_id, status, flagged_items, created_at, stores(name)").order("created_at", { ascending: false }),
    supabase.from("owner_notifications").select("id, ticket_id, kind, item, deadline, created_at, follow_up_inspections(reason, scheduled_for), store_suspensions(reason, lift_reason, stores(name))").is("read_at", null).order("created_at", { ascending: false }),
    supabase.from("store_suspensions").select("id, store_id, reason, item, suspended_at, suspended_by, stores(name)").is("lifted_at", null).order("suspended_at", { ascending: false }),
  ]);
  const suspensions = ((suspensionRows ?? []) as unknown as SuspensionRow[]).map((row) => toActiveSuspension(row));
  const allTickets = (tickets ?? []) as unknown as TicketRow[];
  // AC3.4: an owner with several stores can switch to one store's tickets.
  const selectedStoreId = resolveSelectedStore(params.store, stores ?? []);
  const ownerTickets = forStore(allTickets, selectedStoreId);
  const photoPaths = ownerTickets.flatMap((ticket) =>
    ticket.flagged_items.flatMap((item) => (item.photo_path ? [item.photo_path] : [])),
  );
  const { data: signedPhotos } = photoPaths.length > 0
    ? await supabase.storage.from("inspection-photos").createSignedUrls(photoPaths, 60 * 60)
    : { data: [] };
  const photoUrls = Object.fromEntries(
    (signedPhotos ?? []).flatMap((photo) => photo.signedUrl ? [[photo.path, photo.signedUrl]] : []),
  );

  const view: OwnerView = OWNER_VIEWS.includes(params.view as OwnerView) ? params.view as OwnerView : "today";
  const ticketsById = new Map(allTickets.map((ticket) => [ticket.id, ticket]));
  const notificationViews: NotificationView[] = ((notifications ?? []) as OwnerNotification[]).map((notification) => {
    const ticket = notification.ticket_id ? ticketsById.get(notification.ticket_id) : undefined;
    return { ...notification, store: notificationStore(notification, storeNameOf(ticket?.stores, "your store")), ticketResolved: ticket?.status === "resolved" };
  });

  return <Workspace role={viewer.role} name={viewer.full_name} demo={isDemoEmail(viewer.email)} stores={stores ?? []} tickets={ownerTickets} notifications={notificationViews} suspensions={suspensions} photoUrls={photoUrls} registered={params.registered === "1"} selectedStoreId={selectedStoreId} view={view} />;
}
