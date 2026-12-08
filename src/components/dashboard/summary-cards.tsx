import Link from "next/link";
import { ArrowRight } from "lucide-react";

export type SummaryCard = { title: string; value: string; detail: string; href: string; linkLabel: string };

/** The row of figures at the top of a workspace, each linking to the section it counts. */
export function SummaryCards({ cards }: { cards: SummaryCard[] }) {
  return <div className="mt-6 grid gap-3 sm:grid-cols-3">
    {cards.map((card) => <Link key={card.title} href={card.href} className="group rounded-xl border bg-card p-4 transition-colors hover:border-primary/40">
      <p className="text-xs font-medium text-muted-foreground">{card.title}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{card.value}</p>
      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{card.detail}</p>
      <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">{card.linkLabel}<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span>
    </Link>)}
  </div>;
}
