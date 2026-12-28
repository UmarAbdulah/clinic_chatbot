import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { FREE_SERVICE_PER_MONTH, monthlyUsage, type Usage } from "@/lib/cost";
import { addDaysToDate, localDate } from "@/lib/time";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function UsagePage({ params }: PageProps<"/c/[slug]/usage">) {
  const { slug } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  const thisMonth = localDate(new Date(), clinic.timezone).slice(0, 7);
  const lastMonth = addDaysToDate(`${thisMonth}-01`, -1).slice(0, 7);
  const [current, previous] = await asUser(user.id, async (tx) => [
    await monthlyUsage(tx, clinic.id, thisMonth),
    await monthlyUsage(tx, clinic.id, lastMonth),
  ]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Usage</h1>
      <p className="text-sm text-muted-foreground">WhatsApp messages your clinic has sent. Simulator messages are free and not counted.</p>
      <div className="grid max-w-3xl gap-4 md:grid-cols-2">
        <Month title="This month" month={thisMonth} usage={current} />
        <Month title="Last month" month={lastMonth} usage={previous} />
      </div>
      <p className="text-sm text-muted-foreground">Estimate. Meta bills your WhatsApp account directly.</p>
    </div>
  );
}

function Month({ title, month, usage }: { title: string; month: string; usage: Usage }) {
  const rows: [string, string | number][] = [
    ["Replies to patients", usage.byCategory.service],
    ["Free replies used", `${usage.freeServiceUsed} of ${FREE_SERVICE_PER_MONTH}`],
    ["Reminders and alerts", usage.byCategory.utility],
  ];
  if (usage.byCategory.marketing) rows.push(["Charged by Meta as marketing", usage.byCategory.marketing]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title} <span className="text-sm font-normal text-muted-foreground">{month}</span></CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-3xl font-semibold tabular-nums">${usage.estimatedUsd.toFixed(2)}</p>
        <dl className="space-y-1 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
