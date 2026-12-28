import type { DoctorChoice } from "../booking";

export type Inbound = { kind: "text"; text: string } | { kind: "reply"; id: string };

export type Btn = { id: string; title: string };
export type Row = { id: string; title: string; description?: string };
export type TemplatePurpose = "reminder" | "waitlist_offer" | "staff_booking_confirm";

export type Outbound =
  | { kind: "text"; body: string }
  | { kind: "buttons"; body: string; buttons: Btn[] }
  | { kind: "list"; body: string; buttonText: string; rows: Row[] }
  | { kind: "template"; purpose: TemplatePurpose; params: string[]; buttons: Btn[] };

export type Relation = "self" | "parent" | "child" | "spouse" | "other";
const RELATIONS: Relation[] = ["self", "parent", "child", "spouse", "other"];

export type ParsedId =
  | { type: "menu"; item: "book" | "mine" | "info" | "staff" }
  | { type: "patient"; patientId: string }
  | { type: "newPatient" }
  | { type: "relation"; relation: Relation }
  | { type: "doctor"; choice: DoctorChoice }
  | { type: "doctorPage"; page: number }
  | { type: "specialty"; specialty: string }
  | { type: "specialtyPage"; page: number }
  | { type: "day"; date: string }
  | { type: "time"; doctorId: string; at: Date; resched?: true }
  | { type: "moreTimes"; after: Date }
  | { type: "waitlistJoin" }
  | { type: "appt"; id: string }
  | { type: "apptCancel"; id: string }
  | { type: "apptResched"; id: string }
  | { type: "reminder"; action: "confirm" | "cancel" | "resched"; id: string }
  | { type: "offerYes"; offerId: string }
  | { type: "back" }
  | { type: "unknown" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s?: string) => !!s && UUID.test(s);
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z")) &&
  new Date(s + "T00:00:00Z").toISOString().startsWith(s);
const isEpoch = (s?: string) => !!s && /^\d{10,14}$/.test(s);
const isPage = (s?: string) => !!s && /^\d{1,3}$/.test(s) && Number(s) >= 1;
const dec = (s: string) => {
  try { return decodeURIComponent(s); } catch { return null; }
};

/** Parses a button/list reply id. Anything malformed is "unknown" and leads back to the menu. */
export function parseId(id: string): ParsedId {
  const p = id.split(":");
  const unknown: ParsedId = { type: "unknown" };
  switch (p[0]) {
    case "menu":
      return p.length === 2 && ["book", "mine", "info", "staff"].includes(p[1]) ? { type: "menu", item: p[1] as "book" | "mine" | "info" | "staff" } : unknown;
    case "pat":
      if (p[1] === "new" && p.length === 2) return { type: "newPatient" };
      return p.length === 2 && isUuid(p[1]) ? { type: "patient", patientId: p[1] } : unknown;
    case "rel":
      return p.length === 2 && RELATIONS.includes(p[1] as Relation) ? { type: "relation", relation: p[1] as Relation } : unknown;
    case "doc":
      if (p[1] === "any" && p.length === 2) return { type: "doctor", choice: { any: true } };
      if (p[1] === "any" && p.length === 3) {
        const specialty = dec(p[2]);
        return specialty ? { type: "doctor", choice: { any: true, specialty } } : unknown;
      }
      return p.length === 2 && isUuid(p[1]) ? { type: "doctor", choice: { id: p[1] } } : unknown;
    case "docpage":
      return p.length === 2 && isPage(p[1]) ? { type: "doctorPage", page: Number(p[1]) } : unknown;
    case "spec": {
      const specialty = p.length === 2 ? dec(p[1]) : null;
      return specialty ? { type: "specialty", specialty } : unknown;
    }
    case "specpage":
      return p.length === 2 && isPage(p[1]) ? { type: "specialtyPage", page: Number(p[1]) } : unknown;
    case "day":
      return p.length === 2 && isDate(p[1]) ? { type: "day", date: p[1] } : unknown;
    case "time":
      if (p.length === 3 && isUuid(p[1]) && isEpoch(p[2])) return { type: "time", doctorId: p[1], at: new Date(Number(p[2])) };
      if (p.length === 4 && p[3] === "r" && isUuid(p[1]) && isEpoch(p[2])) {
        return { type: "time", doctorId: p[1], at: new Date(Number(p[2])), resched: true };
      }
      return unknown;
    case "more":
      return p.length === 2 && isEpoch(p[1]) ? { type: "moreTimes", after: new Date(Number(p[1])) } : unknown;
    case "wl":
      return p.length === 2 && p[1] === "join" ? { type: "waitlistJoin" } : unknown;
    case "appt":
      if (p.length === 2 && isUuid(p[1])) return { type: "appt", id: p[1] };
      if (p.length === 3 && p[1] === "cancel" && isUuid(p[2])) return { type: "apptCancel", id: p[2] };
      if (p.length === 3 && p[1] === "resched" && isUuid(p[2])) return { type: "apptResched", id: p[2] };
      return unknown;
    case "rem":
      return p.length === 3 && ["confirm", "cancel", "resched"].includes(p[1]) && isUuid(p[2])
        ? { type: "reminder", action: p[1] as "confirm" | "cancel" | "resched", id: p[2] }
        : unknown;
    case "offer":
      return p.length === 3 && p[1] === "yes" && isUuid(p[2]) ? { type: "offerYes", offerId: p[2] } : unknown;
    case "back":
      return p.length === 1 ? { type: "back" } : unknown;
    default:
      return unknown;
  }
}

export function makeId(p: ParsedId): string {
  switch (p.type) {
    case "menu": return `menu:${p.item}`;
    case "patient": return `pat:${p.patientId}`;
    case "newPatient": return "pat:new";
    case "relation": return `rel:${p.relation}`;
    case "doctor":
      if ("id" in p.choice) return `doc:${p.choice.id}`;
      return p.choice.specialty ? `doc:any:${encodeURIComponent(p.choice.specialty)}` : "doc:any";
    case "doctorPage": return `docpage:${p.page}`;
    case "specialty": return `spec:${encodeURIComponent(p.specialty)}`;
    case "specialtyPage": return `specpage:${p.page}`;
    case "day": return `day:${p.date}`;
    case "time": return `time:${p.doctorId}:${p.at.getTime()}${p.resched ? ":r" : ""}`;
    case "moreTimes": return `more:${p.after.getTime()}`;
    case "waitlistJoin": return "wl:join";
    case "appt": return `appt:${p.id}`;
    case "apptCancel": return `appt:cancel:${p.id}`;
    case "apptResched": return `appt:resched:${p.id}`;
    case "reminder": return `rem:${p.action}:${p.id}`;
    case "offerYes": return `offer:yes:${p.offerId}`;
    case "back": return "back";
    case "unknown": return "unknown";
  }
}
