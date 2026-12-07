import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type SummaryCard = { title: string; value: string; detail: string; href: string; linkLabel: string };

/** The row of figures at the top of a workspace, each linking to the section it counts. */
export function SummaryCards({ cards }: { cards: SummaryCard[] }) {
  return <div className="mt-8 grid gap-5 md:grid-cols-3">
    {cards.map((card) => <Card key={card.title}>
      <CardHeader className="pb-2">
        <CardDescription>{card.title}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">{card.value}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{card.detail}</p>
        <Link href={card.href} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">{card.linkLabel}<ArrowRight className="h-4 w-4" /></Link>
      </CardContent>
    </Card>)}
  </div>;
}
