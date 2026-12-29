/** Small pieces both patient pages use. */
export const DOT: Record<string, string> = { booked: "bg-purple-500", confirmed: "bg-teal-500", completed: "bg-green-500", cancelled: "bg-red-500", no_show: "bg-orange-500" };

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export function Consent({ optedOut, consent }: { optedOut: boolean; consent: boolean }) {
  const [text, style] = optedOut ? ["Opted out, do not message", "bg-red-100 text-red-800"] : consent ? ["WhatsApp OK", "bg-teal-100 text-teal-900"] : ["No WhatsApp consent", "bg-orange-100 text-orange-900"];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${style}`}>{text}</span>;
}

const GRADIENTS = ["from-teal-400 to-cyan-600", "from-violet-400 to-fuchsia-600", "from-amber-300 to-orange-500", "from-sky-400 to-indigo-600", "from-rose-400 to-pink-600", "from-emerald-400 to-teal-700"];
/** The same person always gets the same colours. */
export const gradient = (name: string) => GRADIENTS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % GRADIENTS.length];
