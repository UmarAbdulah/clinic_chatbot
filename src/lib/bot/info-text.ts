export type ClinicInfo = { address?: string | null; opening_hours?: string; phone?: string | null; parking?: string; fees?: string; website?: string };

/** The "Clinic info" message patients get. Settings shows the same text as a preview. */
export function infoText(name: string, i: ClinicInfo): string {
  return [
    name,
    i.address && `Address: ${i.address}`,
    i.opening_hours && `Opening hours: ${i.opening_hours}`,
    i.phone && `Phone: ${i.phone}`,
    i.parking && `Parking: ${i.parking}`,
    i.fees && `Fees: ${i.fees}`,
    i.website && `Website: ${i.website}`,
  ].filter(Boolean).join("\n");
}
