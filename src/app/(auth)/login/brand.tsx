/** The FloeAI mark: a pulse line in a rounded square. */
export function Brand({ className = "" }: { className?: string }) {
  return (
    <p className={`flex items-center gap-2.5 text-[1.05rem] font-semibold tracking-tight ${className}`}>
      <svg aria-hidden viewBox="0 0 32 32" className="size-8">
        <rect width="32" height="32" rx="8" className="fill-foreground" />
        <path d="M6 17h5l2.5-7 5 13 2.5-6h5" fill="none" stroke="#5eead4" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      FloeAI Clinic
    </p>
  );
}
