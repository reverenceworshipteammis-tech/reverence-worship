import { ChevronRight, type LucideIcon } from "lucide-react";

const coverColors = [
  "from-blue-500 to-indigo-700",
  "from-teal-500 to-cyan-800",
  "from-violet-500 to-purple-800",
  "from-rose-400 to-pink-700",
  "from-sky-500 to-blue-800",
];

export function MobileMusicRow({ id, title, icon: Icon, onOpen, children, actions }: {
  actions?: React.ReactNode;
  id: number;
  title: string;
  icon: LucideIcon;
  onOpen: () => void;
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="group flex min-w-0 flex-1 items-center gap-3 p-3 text-left transition-colors hover:bg-blue-50/60 focus-visible:outline-offset-[-3px] active:bg-blue-50 sm:p-4"
      >
        <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-xl bg-linear-to-br text-white ${coverColors[id % coverColors.length]}`}>
          <Icon className="size-6" />
        </span>
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <span className="block text-sm font-semibold leading-5 text-blue-950">{title}</span>
          {children}
        </span>
        {!actions && <ChevronRight aria-hidden className="size-4 shrink-0 text-slate-400 group-hover:text-blue-600" />}
      </button>
      {actions}
    </li>
  );
}
