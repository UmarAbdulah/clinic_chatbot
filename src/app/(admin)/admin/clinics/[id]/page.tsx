import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { TEMPLATES } from "@/lib/templates";
import type { TemplatePurpose } from "@/lib/bot/types";
import { LaunchPath, Stage } from "@/components/admin/launch";
import { ConnectionForm, CopyBox, ModeButton, TemplateForm, TestMessageForm } from "../../forms";

export default async function AdminClinicPage({ params }: PageProps<"/admin/clinics/[id]">) {
  const { id } = await params;
  const admin = await requirePlatformAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await asUser(admin.id, async (tx) => {
    // Deliberately not select *: the encrypted token stays on the server.
    const [clinic] = await tx`select id, name, slug, channel_mode, wa_phone_number_id, wa_business_account_id,
      wa_access_token_encrypted is not null as has_token, wa_token_invalid from clinics where id = ${id}`;
    if (!clinic) return null;
    const templates = await tx`select purpose, name, language, approved from wa_templates where clinic_id = ${id}`;
    const [t] = await tx`select admin_test_sent(${id}) as ok`;
    return { clinic, templates, tested: t.ok as boolean };
  });
  if (!data) notFound();
  const { clinic, templates, tested } = data;
  const connected = !!clinic.wa_phone_number_id && clinic.has_token && !clinic.wa_token_invalid;
  const approved = templates.filter((t) => t.approved).length === 3;
  const live = clinic.channel_mode === "whatsapp";

  return (
    <div className="space-y-6">
      <header className="space-y-4 rounded-3xl bg-gradient-to-br from-[#0b1f33] via-[#12304d] to-[#312e81] p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <Link href="/admin" className="text-sm text-teal-300 underline">← Clinics</Link>
            <h1 className="text-3xl font-extrabold tracking-tight break-words">{clinic.name}</h1>
            <p className="text-sm font-semibold text-slate-300">{live ? "In orbit: patients are getting real messages" : "On the launch pad: not live yet"}</p>
          </div>
          <p className="flex items-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold"><Lock aria-hidden className="size-4 shrink-0 text-teal-300" />Patient data is private to the clinic</p>
        </div>
        <LaunchPath steps={[["Number connected", connected], ["Test message sent", tested], ["Templates approved", approved], ["Live", live]]} />
      </header>

      <Stage n={1} title="Connect WhatsApp" done={connected}>
        <div className="grid gap-3 rounded-2xl bg-slate-50 p-3 lg:grid-cols-2">
          <p className="text-sm font-semibold text-muted-foreground lg:col-span-2">Set these once in the Meta app.</p>
          <CopyBox label="Callback URL" value={`${process.env.APP_URL ?? ""}/api/whatsapp/webhook`} />
          <CopyBox label="Verify token" value={process.env.META_VERIFY_TOKEN ?? ""} />
        </div>
        {clinic.wa_token_invalid && <p className="rounded-xl bg-rose-100 p-3 text-sm font-bold text-rose-800">Meta rejected the saved token. Save a new one.</p>}
        {clinic.has_token && <p className="text-sm text-muted-foreground">A token is saved. To change anything, enter it again.</p>}
        <ConnectionForm clinicId={clinic.id} phoneNumberId={clinic.wa_phone_number_id ?? ""} wabaId={clinic.wa_business_account_id ?? ""} />
      </Stage>

      <Stage n={2} title="Send a test message" done={tested}>
        <p className="text-sm text-muted-foreground">
          First send any message to the clinic’s number from your phone: WhatsApp only allows a plain message within 24 hours.
        </p>
        <TestMessageForm clinicId={clinic.id} />
      </Stage>

      <Stage n={3} title="Message templates" done={approved}>
        <p className="text-sm text-muted-foreground">Submit these in the clinic’s WhatsApp Manager (category Utility), then tick each one once approved.</p>
        <div className="grid gap-4 lg:grid-cols-3">
          {(Object.keys(TEMPLATES) as TemplatePurpose[]).map((purpose) => {
            const saved = templates.find((t) => t.purpose === purpose);
            return (
              <div key={purpose} role="group" aria-label={purpose} className="flex flex-col gap-3 rounded-2xl border p-3">
                <div className="flex-1 rounded-xl bg-[#e7ded3] p-3">
                  <p className="rounded-2xl rounded-bl-sm bg-white px-3 py-2 text-sm text-slate-800 shadow">{TEMPLATES[purpose].body}</p>
                  <p className="mt-2 flex flex-wrap gap-1">{TEMPLATES[purpose].buttons.map((b) => <span key={b} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-teal-700 shadow">{b}</span>)}</p>
                </div>
                {saved?.approved && <p className="w-fit -rotate-3 rounded border-2 border-teal-600 px-2 text-xs font-extrabold tracking-widest text-teal-700 uppercase">Approved</p>}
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
        </div>
      </Stage>

      <Stage n={4} title="Lift-off" done={live}>
        <ModeButton clinicId={clinic.id} live={live} />
      </Stage>
    </div>
  );
}
