"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { motion } from "motion/react";
import { Rocket } from "lucide-react";
import { gradient, initials } from "@/components/patients/shared";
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
      <Button type="submit" className="h-11" disabled={busy}>{submit}</Button>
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
  const [preview, setPreview] = useState({ name: "", slug: "" });
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form
        className="space-y-4 rounded-3xl border bg-white p-5 shadow-lg sm:p-7"
        onChange={(e) => {
          const f = new FormData(e.currentTarget);
          setPreview({ name: s(f, "name"), slug: s(f, "slug") });
        }}
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        try {
          const r = await createClinic({ name: s(f, "name"), slug: s(f, "slug"), ownerEmail: s(f, "ownerEmail") });
          if (!r.ok) return void toast.error(r.error);
          if (r.warning) toast.warning(r.warning, { duration: 10000 });
          else toast.success("Clinic created and invite sent");
          router.push(`/admin/clinics/${r.id}`);
        } finally {
          setBusy(false);
        }
      }}
      >
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#0b1f33]">New clinic</h1>
          <p className="text-sm text-muted-foreground">It starts in demo mode, so you can show the full flow before any Meta approval.</p>
        </div>
        <Field label="Clinic name" name="name" required />
        <Field label="Web address (used in the dashboard link)" name="slug" required placeholder="sunrise-clinic" />
        <Field label="Login email" name="ownerEmail" type="email" required />
        <Button type="submit" className="h-12 w-full bg-gradient-to-r from-teal-600 to-violet-600 text-base font-bold" disabled={busy}>Create clinic and send invite</Button>
      </form>

      <aside aria-label="Preview" className="overflow-hidden rounded-3xl bg-[#0b1f33] p-6 text-center text-white shadow-xl lg:sticky lg:top-6">
        <motion.div aria-hidden className="mx-auto w-fit" animate={{ y: [0, -12, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}>
          <Rocket className="size-16 -rotate-45 fill-amber-300 text-amber-300 drop-shadow-[0_0_20px_#fcd34d]" />
        </motion.div>
        <motion.span key={initials(preview.name)} aria-hidden initial={{ scale: 0.6 }} animate={{ scale: 1 }}
          className={`mx-auto mt-6 grid size-20 place-items-center rounded-3xl bg-gradient-to-br text-2xl font-extrabold ${gradient(preview.name || "New clinic")}`}>
          {initials(preview.name) || "?"}
        </motion.span>
        <p className="mt-3 text-2xl font-extrabold break-words">{preview.name || "Your new clinic"}</p>
        <p className="text-sm break-all text-teal-300">/c/{preview.slug || "web-address"}</p>
        <p className="mx-auto mt-4 w-fit rounded-full bg-amber-300 px-3 py-1 text-xs font-extrabold text-[#0b1f33]">Starts in demo mode</p>
      </aside>
    </div>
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
      <label className="flex h-11 items-center gap-2 text-sm">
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
      className="h-12 px-6 text-base font-bold"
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
        <Input readOnly aria-label={label} value={value} className="h-11" />
        <Button type="button" variant="outline" className="h-11" onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copied"))}>Copy</Button>
      </div>
    </div>
  );
}

export function RateForm({ today }: { today: string }) {
  return (
    <ActionForm
      className="space-y-3 [&_button[type=submit]]:w-full [&_input]:h-11 [&_select]:h-11 [&>div]:w-full [&_[data-slot=native-select-wrapper]]:w-full"
      submit="Save rate"
      action={(f) => upsertRate(s(f, "category") as "utility", Number(s(f, "usd")), s(f, "from"))}
    >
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
