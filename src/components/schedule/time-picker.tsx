"use client";

import { useEffect, useState } from "react";
import { freeTimes } from "@/app/(clinic)/c/[slug]/actions";
import { NativeSelect } from "@/components/native-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type DoctorOption = { id: string; name: string };
export type Choice = { doctorId: string; date: string; at: string };

/** Doctor, day and one of that day's free times. */
export function TimePicker({
  slug, doctors, value, onChange,
}: {
  slug: string;
  doctors: DoctorOption[];
  value: Choice;
  onChange: (c: Choice) => void;
}) {
  const [loaded, setLoaded] = useState<{ key: string; times: { at: string; label: string }[] }>({ key: "", times: [] });
  const key = `${value.doctorId}|${value.date}`;
  const times = loaded.key === key ? loaded.times : null;

  useEffect(() => {
    let current = true;
    freeTimes(slug, value.doctorId, value.date).then((t) => current && setLoaded({ key, times: t }));
    return () => {
      current = false;
    };
  }, [slug, value.doctorId, value.date, key]);

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="col-span-2 space-y-1">
        <Label htmlFor="pick-doctor">Doctor</Label>
        <NativeSelect id="pick-doctor" value={value.doctorId} onChange={(e) => onChange({ ...value, doctorId: e.target.value, at: "" })}>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </NativeSelect>
      </div>
      <div className="space-y-1">
        <Label htmlFor="pick-date">Day</Label>
        <Input id="pick-date" type="date" required value={value.date} onChange={(e) => e.target.value && onChange({ ...value, date: e.target.value, at: "" })} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="pick-time">Time</Label>
        <NativeSelect id="pick-time" required value={value.at} onChange={(e) => onChange({ ...value, at: e.target.value })}>
          <option value="">{times === null ? "Loading…" : times.length ? "Choose a time" : "No free times"}</option>
          {times?.map((t) => <option key={t.at} value={t.at}>{t.label}</option>)}
        </NativeSelect>
      </div>
    </div>
  );
}
