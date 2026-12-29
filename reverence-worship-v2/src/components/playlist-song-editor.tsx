import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, SlidersHorizontal, X } from "lucide-react";

export type DraftSong = { id: number; originalTitle?: string; title: string; keySignature: string; assignedSinger: string };

function row(id: number, title = ""): DraftSong {
  return { id, title, keySignature: "", assignedSinger: "" };
}

export function PlaylistSongEditor({ songs, onChange, libraryOnly = false }: {
  libraryOnly?: boolean;
  songs: DraftSong[];
  onChange: (songs: DraftSong[]) => void;
}) {
  const rows = songs.length ? songs : [row(0)];
  const nextId = useRef(Math.max(...rows.map((song) => song.id)) + 1);
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  function focus(index: number) {
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLInputElement>("input[data-title]")[index]?.focus());
  }

  function insert(index: number) {
    const next = [...rows];
    next.splice(index, 0, row(nextId.current++));
    onChange(next);
    focus(index);
  }

  function move(from: number, to: number) {
    if (to === from || to < 0 || to >= rows.length) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }

  function update(index: number, fields: Partial<DraftSong>) {
    onChange(rows.map((song, i) => i === index ? { ...song, ...fields } : song));
  }

  return (
    <>
      <ol ref={list} className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {rows.map((song, i) => (
          <li key={song.id} className={drag?.to === i ? "rounded-xl bg-blue-100" : ""}>
            <div className="flex items-center py-1 pr-1 focus-within:rounded-xl focus-within:bg-blue-50/60">
              <button type="button" aria-label={"Move song " + (i + 1)} title="Drag or use arrow keys to reorder"
                className="flex h-11 w-11 shrink-0 touch-none cursor-grab items-center justify-center text-xs font-semibold text-slate-500 active:cursor-grabbing"
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                  event.preventDefault();
                  move(i, i + (event.key === "ArrowDown" ? 1 : -1));
                }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDrag({ from: i, to: i });
                }}
                onPointerMove={(event) => {
                  if (!drag || !list.current) return;
                  const nodes = Array.from(list.current.children);
                  const to = nodes.findIndex((node) => node.getBoundingClientRect().bottom > event.clientY);
                  setDrag({ ...drag, to: to < 0 ? nodes.length - 1 : to });
                }}
                onPointerUp={() => {
                  if (drag) move(drag.from, drag.to);
                  setDrag(null);
                }}
                onLostPointerCapture={() => setDrag(null)}>
                <GripVertical className="size-4 text-slate-400" />{i + 1}
              </button>
              {libraryOnly ? (
                <span className="min-w-0 flex-1 py-2 pr-2 text-sm font-semibold text-blue-950 [overflow-wrap:anywhere]">{song.title}</span>
              ) : (
                <input data-title aria-label={"Song " + (i + 1) + " title"} placeholder="Song title" value={song.title}
                  className="min-h-11 min-w-0 flex-1 rounded-lg bg-transparent px-1 text-sm font-medium text-blue-950 outline-none placeholder:font-normal focus:ring-2 focus:ring-inset focus:ring-blue-300"
                  enterKeyHint="next" maxLength={300} onChange={(event) => update(i, { title: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      insert(i + 1);
                    }
                  }}
                  onPaste={(event) => {
                    const text = event.clipboardData.getData("text/plain");
                    if (!/[\r\n]/.test(text)) return;
                    event.preventDefault();
                    const titles = text.split(/\r\n?|\n/).map((line) => line.trim().replace(/^(?:\d+[.)]|[-*•])\s+/, "").trim()).filter(Boolean);
                    if (!titles.length) return;
                    const next = [...rows];
                    const input = event.currentTarget;
                    const replace = !song.title.trim() || (input.selectionStart === 0 && input.selectionEnd === song.title.length);
                    const start = replace ? i : i + 1;
                    next.splice(start, replace ? 1 : 0, ...titles.map((title, j) =>
                      replace && !j ? { ...song, title } : row(nextId.current++, title)));
                    onChange(next);
                    focus(start + titles.length - 1);
                  }} />
              )}
              <input aria-label={"Song " + (i + 1) + " leader"} placeholder="Leader" value={song.assignedSinger}
                maxLength={120} autoComplete="off" enterKeyHint={libraryOnly ? "done" : "next"}
                className="min-h-11 w-[clamp(4.25rem,22%,6.5rem)] min-w-0 shrink-0 border-l border-slate-200 bg-transparent px-2 text-sm text-slate-700 outline-none focus:w-[32%] focus:rounded-lg focus:ring-2 focus:ring-inset focus:ring-blue-300"
                onChange={(event) => update(i, { assignedSinger: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  if (libraryOnly) event.currentTarget.blur();
                  else if (!song.title.trim()) focus(i);
                  else if (i + 1 < rows.length) focus(i + 1);
                  else insert(i + 1);
                }} />
              <button type="button" aria-label={"Song " + (i + 1) + " options"} aria-expanded={expanded === song.id}
                onClick={() => setExpanded(expanded === song.id ? null : song.id)}
                className={"grid size-10 shrink-0 place-items-center rounded-xl hover:bg-blue-50 " + (song.keySignature || expanded === song.id ? "text-blue-700" : "text-slate-500")}>
                <SlidersHorizontal className="size-4" />
              </button>
              <button type="button" aria-label={"Remove song " + (i + 1)} disabled={!songs.length}
                onClick={() => { onChange(rows.filter((_, index) => index !== i)); setExpanded(null); }}
                className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30">
                <X className="size-4" />
              </button>
            </div>
            {song.title.length > 300 ? <p role="alert" className="px-3 pb-2 text-xs text-rose-700">Shorten this title to 300 characters.</p> : null}
            {expanded === song.id ? (
              <div className="grid grid-cols-2 gap-2 px-3 pb-3 text-xs font-medium text-slate-600">
                <label className="col-span-2 grid gap-1">Key
                  <input className="min-w-0 rounded-lg border border-slate-200 px-2" value={song.keySignature} maxLength={30} onChange={(event) => update(i, { keySignature: event.target.value })} />
                </label>
                <button type="button" className="text-blue-700 disabled:opacity-40" disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp className="inline size-4" /> Move up</button>
                <button type="button" className="text-blue-700 disabled:opacity-40" disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}><ArrowDown className="inline size-4" /> Move down</button>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      {!libraryOnly && <button type="button" onClick={() => insert(rows.length)}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50 text-sm font-semibold text-blue-700 hover:bg-blue-100">
        <Plus className="size-4" /> Add another song
      </button>}
    </>
  );
}
