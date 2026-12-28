/** Turns what a person types into E.164 (+447700900123), or null if it isn't a plausible number. */
export function normalisePhone(raw: string, country: "GB" | "ZA"): string | null {
  const code = country === "GB" ? "44" : "27";
  const cleaned = raw.replace(/\(0\)/g, "").replace(/[\s\-.()]/g, "");
  if (!/^\+?\d+$/.test(cleaned)) return null;
  let digits: string;
  if (cleaned.startsWith("+")) digits = cleaned.slice(1);
  else if (cleaned.startsWith("00")) digits = cleaned.slice(2);
  else if (cleaned.startsWith("0")) digits = code + cleaned.slice(1);
  else if (cleaned.startsWith(code) && cleaned.length >= 11) digits = cleaned;
  else if (cleaned.length === 9 || cleaned.length === 10) digits = code + cleaned;
  else return null;
  return /^[1-9]\d{8,14}$/.test(digits) ? `+${digits}` : null;
}
