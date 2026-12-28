"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { NativeSelect } from "@/components/native-select";
import { useRun } from "@/components/use-run";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { connectWhatsApp, createClinic, sendTestMessage, setChannelMode, setTemplate, upsertRate, type AdminResult } from "./actions";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");

function ActionForm({ action, submit, children, success = "Saved", className = "space-y-3" }: {
  action: (f: FormData) => Promise<AdminResult>;
  submit: string;
  children: ReactNode;
  success?: string;
  className?: string;
}) {
  const { busy, run } = useRun();
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        run(() => action(f), success);
      }}
    >
      {children}
      <Button type="submit" size="sm" disabled={busy}>{submit}</Button>
    </form>
  );
}

function Field({ label, name, ...props }: { label: string; name: string } & React.ComponentProps<"input">) {
  return (
    <div className="space-y-1">
      <Label htmlFor={`a-${name}`}>{label}</Label>
      <Input id={`a-${name}`} name={name} {...props} />
    </div>
  );
}

export function NewClinicForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="max-w-md space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        try {
          const r = await createClinic({ name: s(f, "name"), slug: s(f, "slug"), country: s(f, "country") as "GB", ownerEmail: s(f, "ownerEmail") });
          if (!r.ok) return void toast.error(r.error);
          if (r.warning) toast.warning(r.warning, { duration: 10000 });
          else toast.success("Clinic created and owner invited");
          router.push(`/admin/clinics/${r.id}`);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Clinic name" name="name" required />
      <Field label="Web address (used in the dashboard link)" name="slug" required placeholder="sunrise-clinic" />
      <div className="space-y-1">
        <Label htmlFor="a-country">Country</Label>
        <NativeSelect id="a-country" name="country" defaultValue="GB">
          <option value="GB">United Kingdom</option>
          <option value="ZA">South Africa</option>
        </NativeSelect>
      </div>
      <Field label="Owner’s email" name="ownerEmail" type="email" required />
      <Button type="submit" disabled={busy}>Create clinic and invite owner</Button>
    </form>
  );
}

export function ConnectionForm({ clinicId, phoneNumberId, wabaId }: { clinicId: string; phoneNumberId: string; wabaId: string }) {
  return (
    <ActionForm submit="Save connection" action={(f) => connectWhatsApp(clinicId, { phoneNumberId: s(f, "phoneNumberId"), wabaId: s(f, "wabaId"), token: s(f, "token") })}>
      <Field label="Phone number ID" name="phoneNumberId" defaultValue={phoneNumberId} required />
      <Field label="WhatsApp Business Account ID" name="wabaId" defaultValue={wabaId} required />
      <Field label="Permanent system-user token (stored encrypted, never shown again)" name="token" type="password" autoComplete="off" required />
    </ActionForm>
  );
}

export function TestMessageForm({ clinicId }: { clinicId: string }) {
  return (
    <ActionForm className="flex flex-wrap items-end gap-3" submit="Send test message" success="Meta accepted the message" action={(f) => sendTestMessage(clinicId, s(f, "to"))}>
      <Field label="Your mobile number" name="to" type="tel" required placeholder="+44 7700 900123" />
    </ActionForm>
  );
}

export function TemplateForm({ clinicId, purpose, name, language, approved }: {
  clinicId: string; purpose: "reminder" | "waitlist_offer" | "staff_booking_confirm"; name: string; language: string; approved: boolean;
}) {
  const [ok, setOk] = useState(approved);
  return (
    <ActionForm className="flex flex-wrap items-end gap-3" submit="Save" action={(f) => setTemplate(clinicId, purpose, s(f, `name-${purpose}`), ok, s(f, `lang-${purpose}`))}>
      <Field label={purpose} name={`name-${purpose}`} defaultValue={name} required />
      <div className="w-24"><Field label="Language" name={`lang-${purpose}`} defaultValue={language} required /></div>
      <label className="flex h-8 items-center gap-2 text-sm">
        <Checkbox checked={ok} onCheckedChange={(v) => setOk(v === true)} /> Approved by Meta
      </label>
    </ActionForm>
  );
}

export function ModeButton({ clinicId, live }: { clinicId: string; live: boolean }) {
  const { busy, run } = useRun();
  return (
    <Button
      variant={live ? "outline" : "default"}
      disabled={busy}
      onClick={() =>
        window.confirm(live ? "Switch back to demo mode? Patients will stop receiving messages." : "Go live? Real messages will be sent to patients.") &&
        run(() => setChannelMode(clinicId, live ? "simulator" : "whatsapp"), live ? "Back in demo mode" : "Clinic is live")}
    >
      {live ? "Switch back to demo mode" : "Go live on WhatsApp"}
    </Button>
  );
}

export function CopyBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex gap-2">
        <Input readOnly aria-label={label} value={value} />
        <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copied"))}>Copy</Button>
      </div>
    </div>
  );
}

export function RateForm({ today }: { today: string }) {
  return (
    <ActionForm
      className="flex flex-wrap items-end gap-3"
      submit="Save rate"
      action={(f) => upsertRate(s(f, "country") as "GB", s(f, "category") as "utility", Number(s(f, "usd")), s(f, "from"))}
    >
      <div className="space-y-1">
        <Label htmlFor="a-country">Country</Label>
        <NativeSelect id="a-country" name="country"><option value="GB">GB</option><option value="ZA">ZA</option></NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="a-category">Category</Label>
        <NativeSelect id="a-category" name="category">
          <option value="service">service</option><option value="utility">utility</option><option value="marketing">marketing</option>
        </NativeSelect>
      </div>
      <Field label="USD per message" name="usd" type="number" step="0.00001" min="0" required />
      <Field label="From" name="from" type="date" defaultValue={today} required />
    </ActionForm>
  );
}
