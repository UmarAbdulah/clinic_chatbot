import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { clinicOverview } from "@/lib/dashboard/admin";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default async function AdminPage() {
  const admin = await requirePlatformAdmin();
  const clinics = await asUser(admin.id, (tx) => clinicOverview(tx, new Date()));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Clinics</h1>
      {clinics.length === 0 ? (
        <p className="text-muted-foreground">No clinics yet. <Link className="underline" href="/admin/clinics/new">Create the first one</Link>.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Clinic</TableHead><TableHead>Country</TableHead><TableHead>Status</TableHead>
              <TableHead className="text-right">Messages this month</TableHead><TableHead className="text-right">Est. Meta cost</TableHead>
              <TableHead className="text-right">Appointments this month</TableHead><TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {clinics.map((c) => (
              <TableRow key={c.id}>
                <TableCell><Link className="font-medium underline-offset-4 hover:underline" href={`/admin/clinics/${c.id}`}>{c.name}</Link></TableCell>
                <TableCell>{c.country}</TableCell>
                <TableCell className="space-x-1">
                  {!c.active && <Badge variant="destructive">Inactive</Badge>}
                  <Badge variant={c.channelMode === "whatsapp" ? "default" : "secondary"}>{c.channelMode === "whatsapp" ? "Live" : "Demo"}</Badge>
                  {c.tokenInvalid && <Badge variant="destructive">WhatsApp disconnected</Badge>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{c.messages}</TableCell>
                <TableCell className="text-right tabular-nums">${c.estimatedUsd.toFixed(2)}</TableCell>
                <TableCell className="text-right tabular-nums">{c.appointments}</TableCell>
                <TableCell><Link className="underline" href={`/c/${c.slug}`}>Open dashboard</Link></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
