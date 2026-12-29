import type { Tx } from "../db";

export type PatientGroup = {
  contact_id: string;
  phone: string;
  consent: boolean;
  opted_out: boolean;
  patients: { id: string; name: string; relation: string; visits: { at: string; status: string; doctor: string }[] }[];
};

const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

/** Patients grouped by phone number (families), filtered by name or number. */
export async function searchPatients(tx: Tx, clinicId: string, term: string, limit = 50): Promise<PatientGroup[]> {
  const t = term.trim();
  // "07700 900123" and "+44 7700 900123" should both find +447700900123.
  const digits = /^[\d\s()+-]+$/.test(t) ? t.replace(/\D/g, "").replace(/^0+/, "") : "";
  return tx<PatientGroup[]>`
    select c.id as contact_id, c.phone, c.wa_consent as consent, c.opted_out,
      json_agg(json_build_object('id', p.id, 'name', p.name, 'relation', p.relation, 'visits', coalesce((
        select json_agg(json_build_object('at', v.starts_at, 'status', v.status, 'doctor', v.doctor) order by v.starts_at)
        from (select a.starts_at, a.status, d.name as doctor from appointments a join doctors d on d.id = a.doctor_id
          where a.patient_id = p.id order by a.starts_at desc limit 12) v), '[]')) order by p.name) as patients
    from contacts c join patients p on p.contact_id = c.id and not p.deleted
    where c.clinic_id = ${clinicId}
      and (${t === ""}
        or exists (select 1 from patients x where x.contact_id = c.id and not x.deleted and x.name ilike ${like(t)})
        or (${digits.length >= 3} and c.phone like ${like(digits)}))
    group by c.id
    order by min(lower(p.name))
    limit ${limit}`;
}

export async function patientDetail(tx: Tx, clinicId: string, patientId: string) {
  const [patient] = await tx`
    select p.id, p.name, p.relation, p.contact_id, c.phone, c.wa_consent, c.wa_consent_source, c.wa_consent_at, c.opted_out
    from patients p join contacts c on c.id = p.contact_id
    where p.id = ${patientId} and p.clinic_id = ${clinicId} and not p.deleted`;
  if (!patient) return null;
  const appointments = await tx`select a.id, a.starts_at, a.status, a.source, d.name as doctor
    from appointments a join doctors d on d.id = a.doctor_id where a.patient_id = ${patientId} order by a.starts_at desc limit 100`;
  const family = await tx`select id, name, relation from patients
    where contact_id = ${patient.contact_id} and id <> ${patientId} and not deleted order by name`;
  return { patient, appointments, family };
}
