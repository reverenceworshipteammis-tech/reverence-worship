import { useRef, useState } from "react";
import { EllipsisVertical, Pencil, Trash2 } from "lucide-react";

export function PlaylistActions({ title, onEdit, onDelete }: {
  title: string;
  onEdit?: () => void;
  onDelete?: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (!onDelete || busy) return;
    setBusy(true);
    setError("");
    try {
      await onDelete();
      dialog.current?.close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t delete playlist. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" aria-label={"Actions for " + title} aria-haspopup="dialog"
        className="mr-2 grid size-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-blue-50 hover:text-blue-700"
        onClick={() => { setConfirming(false); setError(""); dialog.current?.showModal(); }}>
        <EllipsisVertical className="size-6" />
      </button>
      <dialog ref={dialog} aria-label={confirming ? "Confirm playlist deletion" : "Playlist actions"}
        onCancel={(event) => { if (busy) event.preventDefault(); }}
        onClick={(event) => { if (!busy && event.target === event.currentTarget) dialog.current?.close(); }}
        className="fixed inset-0 m-auto mb-0 w-full max-w-sm rounded-t-3xl bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/40 sm:mb-auto sm:rounded-3xl">
        <div className="space-y-2 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <h2 className="border-b border-slate-100 pb-3 font-bold text-blue-950 [overflow-wrap:anywhere]">{title}</h2>
          {confirming ? (
            <>
              <p className="py-2 text-sm">Delete this playlist permanently?</p>
              {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
              <button type="button" disabled={busy} onClick={remove} className="min-h-12 w-full rounded-xl bg-rose-600 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? "Deleting…" : "Delete permanently"}
              </button>
            </>
          ) : (
            <>
              {onEdit && <button type="button" onClick={() => { dialog.current?.close(); onEdit(); }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold hover:bg-blue-50">
                <Pencil className="size-4 text-blue-600" /> Edit playlist
              </button>}
              {onDelete && <button type="button" onClick={() => setConfirming(true)}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50">
                <Trash2 className="size-4" /> Delete playlist
              </button>}
            </>
          )}
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()} className="min-h-11 w-full rounded-xl bg-slate-100 text-sm font-semibold">Cancel</button>
        </div>
      </dialog>
    </>
  );
}
