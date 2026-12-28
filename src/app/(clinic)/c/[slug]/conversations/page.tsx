import Link from "next/link";
import { requireClinicMember } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { listConversations, needsReplyCount } from "@/lib/dashboard/conversations";
import { formatSlot } from "@/lib/time";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default async function ConversationsPage({ params, searchParams }: PageProps<"/c/[slug]/conversations">) {
  const { slug } = await params;
  const only = (await searchParams).filter === "needs-reply";
  const { user, clinic } = await requireClinicMember(slug);
  const { list, waiting } = await asUser(user.id, async (tx) => ({
    list: await listConversations(tx, clinic.id, only),
    waiting: await needsReplyCount(tx, clinic.id),
  }));

  return (
    <div className="space-y-4">
      <AutoRefresh />
      <h1 className="text-2xl font-semibold">Conversations</h1>
      <div className="flex gap-2">
        <Button asChild size="sm" variant={only ? "outline" : "default"}><Link href={`/c/${slug}/conversations`}>All</Link></Button>
        <Button asChild size="sm" variant={only ? "default" : "outline"}>
          <Link href={`/c/${slug}/conversations?filter=needs-reply`}>Needs reply ({waiting})</Link>
        </Button>
      </div>
      {list.length === 0 && <p className="text-muted-foreground">{only ? "Nobody is waiting for a reply." : "No messages yet."}</p>}
      <ul className="max-w-2xl divide-y rounded-xl border empty:hidden">
        {list.map((c) => (
          <li key={c.contact_id}>
            <Link prefetch={false} href={`/c/${slug}/conversations/${c.contact_id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-muted">
              <span>
                <span className="font-medium">{c.name ?? c.phone}</span>
                <span className="block text-xs text-muted-foreground">{c.phone} · {formatSlot(c.last_at, clinic.timezone)}</span>
              </span>
              {c.needs_staff && <Badge variant="destructive">Needs reply</Badge>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
