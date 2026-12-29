import { useEffect, useState } from "react";
import { Check, Plus } from "lucide-react";
import { MobileSearch } from "./mobile-search";
import { PlaylistSongEditor, type DraftSong } from "./playlist-song-editor";

type Hymn = { id: number; title: string; preview: string };

export function HymnPicker({ request, songs, onChange }: {
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  songs: DraftSong[];
  onChange: (songs: DraftSong[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Hymn[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  function changeQuery(value: string) {
    setQuery(value);
    setItems(null);
    setFailed(false);
  }

  useEffect(() => {
    if (!query.trim()) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        const data = await request("/api/mobile/playlists/songs?q=" + encodeURIComponent(query.trim()), { signal }) as { items: Hymn[] };
        if (!Array.isArray(data.items)) throw new Error();
        if (!signal.aborted) setItems(data.items);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, request, retry]);

  return (
    <>
      <div onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}>
        <MobileSearch label="Search hymns by title or lyrics" value={query} onChange={changeQuery} />
      </div>
      {query.trim() && (
        failed ? (
          <p role="alert" className="text-sm text-rose-700">
            Couldn’t load hymns. <button type="button" className="font-semibold underline" onClick={() => { setFailed(false); setRetry(retry + 1); }}>Retry</button>
          </p>
        ) : !items?.length ? (
          <p role="status" className="text-sm text-slate-600">{items ? "No hymns found. Try another title or lyric." : "Searching…"}</p>
        ) : (
          <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {items.map((item) => {
              const selected = songs.some((song) => song.id === item.id);
              return (
                <button key={item.id} type="button" disabled={selected} aria-label={(selected ? "Added " : "Add ") + item.title}
                  onClick={() => {
                    onChange([...songs, { id: item.id, title: item.title, keySignature: "", assignedSinger: "" }]);
                    changeQuery("");
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-blue-50 disabled:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-blue-950 [overflow-wrap:anywhere]">{item.title}</span>
                    <span className="block truncate text-xs text-slate-500">{item.preview}</span>
                  </span>
                  {selected ? <Check className="size-5 text-emerald-700" /> : <Plus className="size-5 text-blue-700" />}
                </button>
              );
            })}
          </div>
        )
      )}
      {songs.length > 0 && <PlaylistSongEditor libraryOnly songs={songs} onChange={onChange} />}
    </>
  );
}
