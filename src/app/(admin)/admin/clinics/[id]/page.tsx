import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePlatformAdmin } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { TEMPLATES } from "@/lib/templates";
import type { TemplatePurpose } from "@/lib/bot/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConnectionForm, CopyBox, ModeButton, TemplateForm, TestMessageForm } from "../../forms";

export default async function AdminClinicPage({ params }: PageProps<"/admin/clinics/[id]">) {
  const { id } = await params;
  const admin = await requirePlatformAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await asUser(admin.id, async (tx) => {
    // Deliberately not select *: the encrypted token stays on the server.
    const [clinic] = await tx`select id, name, slug, country, channel_mode, wa_phone_number_id, wa_business_account_id,
      wa_access_token_encrypted is not null as has_token, wa_token_invalid from clinics where id = ${id}`;
    if (!clinic) return null;
    const templates = await tx`select purpose, name, language, approved from wa_templates where clinic_id = ${id}`;
    const [tested] = await tx`select 1 from messages where clinic_id = ${id} and direction = 'out' and channel = 'whatsapp' limit 1`;
    return { clinic, templates, tested: !!tested };
  });
  if (!data) notFound();
  const { clinic, templates, tested } = data;
  const connected = !!clinic.wa_phone_number_id && clinic.has_token && !clinic.wa_token_invalid;
  const approved = templates.filter((t) => t.approved).length === 3;
  const live = clinic.channel_mode === "whatsapp";
  const steps: [string, boolean][] = [
    ["Number connected", connected], ["Test message sent", tested], ["Templates approved", approved], ["Live", live],
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-muted-foreground underline">← Clinics</Link>
        <h1 className="text-2xl font-semibold">{clinic.name}</h1>
        <p className="text-sm">
          {clinic.country} · <Link className="underline" href={`/c/${clinic.slug}`}>Open dashboard</Link>
        </p>
      </div>

      <ol className="flex flex-wrap gap-2">
        {steps.map(([label, done], i) => (
          <li key={label}><Badge variant={done ? "default" : "secondary"}>{done ? "✓" : i + 1} {label}</Badge></li>
        ))}
      </ol>

      <Card>
        <CardHeader><CardTitle>1. Webhook (set once in the Meta app)</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <CopyBox label="Callback URL" value={`${process.env.APP_URL ?? ""}/api/whatsapp/webhook`} />
          <CopyBox label="Verify token" value={process.env.META_VERIFY_TOKEN ?? ""} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>2. WhatsApp connection</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {clinic.wa_token_invalid && <p className="text-sm font-medium text-destructive">Meta rejected the saved token. Save a new one.</p>}
          {clinic.has_token && <p className="text-sm text-muted-foreground">A token is saved. To change anything, enter it again.</p>}
          <ConnectionForm clinicId={clinic.id} phoneNumberId={clinic.wa_phone_number_id ?? ""} wabaId={clinic.wa_business_account_id ?? ""} />
          <p className="text-sm text-muted-foreground">
            Before testing, send any message to the clinic’s number from your phone: WhatsApp only allows a plain message within 24 hours.
          </p>
          <TestMessageForm clinicId={clinic.id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>3. Message templates</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Submit these in the clinic’s WhatsApp Manager (category Utility), then tick each one once approved.</p>
          {(Object.keys(TEMPLATES) as TemplatePurpose[]).map((purpose) => {
            const saved = templates.find((t) => t.purpose === purpose);
            return (
              <div key={purpose} className="space-y-2 rounded-lg border p-3">
                <p className="text-sm">{TEMPLATES[purpose].body}</p>
                <p className="text-xs text-muted-foreground">Buttons: {TEMPLATES[purpose].buttons.join(", ")}</p>
                <TemplateForm
                  clinicId={clinic.id}
                  purpose={purpose}
                  name={saved?.name ?? TEMPLATES[purpose].name}
                  language={saved?.language ?? TEMPLATES[purpose].language}
                  approved={saved?.approved ?? false}
                />
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>4. Go live</CardTitle></CardHeader>
        <CardContent><ModeButton clinicId={clinic.id} live={live} /></CardContent>
      </Card>
    </div>
  );
}
