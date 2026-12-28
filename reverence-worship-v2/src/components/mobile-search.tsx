import { Search } from "lucide-react";

export function MobileSearch({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-slate-500 focus-within:ring-2 focus-within:ring-blue-500">
      <Search aria-hidden className="size-4 shrink-0" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent py-2 text-slate-900 outline-none"
      />
    </label>
  );
}
