import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { playlistSectionLabel } from "@/lib/playlist-rules";

export function PlaylistSectionNames({ numbers, titles, onClose, onSave }: {
  numbers: number[];
  titles: string[];
  onClose: () => void;
  onSave: (titles: string[]) => Promise<void>;
}) {
  const [values, setValues] = useState(titles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function update(number: number, value: string) {
    setValues((current) => current.map((name, index) => index === number ? value : name));
  }

  async function finish() {
    setBusy(true);
    setError("");
    try {
      await onSave(values.map((value) => value.trim()));
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t save names. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-2xl border border-blue-100 bg-blue-50/50 p-3">
      {numbers.map((number) => {
        const label = playlistSectionLabel(number);
        return (
          <div key={number} className="flex items-end gap-1">
            <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold text-slate-600">
              {label}
              <input autoFocus={number === numbers[0]} maxLength={60} value={values[number] ?? ""} placeholder={label}
                onChange={(event) => update(number, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void finish();
                  }
                }}
                className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 font-normal text-slate-900 focus:border-blue-500" />
            </label>
            <button type="button" aria-label={"Reset " + label} title="Restore default name" disabled={!values[number]}
              onClick={() => update(number, "")} className="grid size-11 place-items-center rounded-xl text-blue-700 disabled:text-slate-300">
              <RotateCcw className="size-4" />
            </button>
          </div>
        );
      })}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onClose} className="px-3 text-sm font-semibold text-slate-600">Cancel</button>
        <button type="button" onClick={finish} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">
          {busy ? "Saving…" : "Save names"}
        </button>
      </div>
    </fieldset>
  );
}
