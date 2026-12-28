import { requirePlatformAdmin } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RateForm } from "../forms";

export default async function RatesPage() {
  const admin = await requirePlatformAdmin();
  const rates = await asUser(admin.id, (tx) => tx`select id, country, category, usd_per_message::float8 as usd,
    to_char(effective_from, 'YYYY-MM-DD') as since from message_rates order by country, category, effective_from desc`);
  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Message rates</h1>
      <p className="text-sm text-muted-foreground">Meta’s approximate price per delivered message, used only for cost estimates. A month uses the rate in force on its first day.</p>
      <RateForm today={new Date().toISOString().slice(0, 10)} />
      <Table>
        <TableHeader>
          <TableRow><TableHead>Country</TableHead><TableHead>Category</TableHead><TableHead>USD</TableHead><TableHead>From</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {rates.map((r) => (
            <TableRow key={r.id}>
              <TableCell>{r.country}</TableCell><TableCell>{r.category}</TableCell><TableCell className="tabular-nums">{r.usd}</TableCell><TableCell>{r.since}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
