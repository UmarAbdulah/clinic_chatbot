import { gradient, initials } from "@/components/patients/shared";

/** A face for a number, ringed by what is left of the 24-hour reply window. */
export function RingAvatar({ name, fraction, urgent, size = "size-12" }: { name: string; fraction: number; urgent: boolean; size?: string }) {
  return (
    <span aria-hidden className={`relative flex shrink-0 items-center justify-center ${size}`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="2.5">
        <circle cx="18" cy="18" r="16.5" className="stroke-slate-400/25" />
        {fraction > 0 && <circle cx="18" cy="18" r="16.5" pathLength="100" strokeLinecap="round" strokeDasharray={`${fraction * 100} 100`} className={urgent ? "stroke-orange-400" : "stroke-teal-400"} />}
      </svg>
      <span className={`flex size-[78%] items-center justify-center rounded-full bg-gradient-to-br text-[0.8em] font-bold text-white ${gradient(name)}`}>{initials(name)}</span>
    </span>
  );
}
