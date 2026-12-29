import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, LoaderCircle } from "lucide-react";
import { downloadPlaylistImage, type PlaylistSummary } from "@/lib/playlist-image";
import { groupPlaylistSessionsByService } from "@/lib/playlist-rules";
import { MobileSearch } from "./mobile-search";

type Results = { total: number; items: PlaylistSummary[] };

export function MobilePlaylists({ request }: {
  request: (path: string, options: RequestInit) => Promise<Results>;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [downloading, setDownloading] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query.trim(), page: String(page) });
        const data = await request("/api/mobile/playlists?" + params, { signal: controller.signal });
        if (!controller.signal.aborted) setResults(data);
      } catch {
        if (!controller.signal.aborted) setError("Couldn’t load playlists.");
      }
    }, query ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [request, query, page, retry]);

  function changePage(next: number) {
    setPage(next);
    setResults(null);
    setError("");
  }

  async function download(item: PlaylistSummary) {
    setDownloading(item.id);
    setError("");
    try {
      await downloadPlaylistImage(item);
    } catch {
      setError("Couldn’t download the image. Please try again.");
    } finally {
      setDownloading(null);
    }
  }

  const pages = Math.ceil((results?.total ?? 0) / 5);
  return (
    <div className="space-y-3">
      <MobileSearch label="Search playlists" value={query} onChange={(value) => { setQuery(value); changePage(1); }} />
      {error ? <p role="alert" className="text-sm text-rose-700">{error} {!results && (
        <button className="font-semibold underline" onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</button>
      )}</p> : null}
      {!results && !error ? <p role="status" className="text-center text-sm text-slate-600">Loading playlists…</p> : null}
      {results?.items.map((item) => (
        <article key={item.id} className="relative rounded-2xl border border-slate-200 bg-white shadow-sm">
          <details className="group">
            <summary className="flex min-h-16 cursor-pointer items-center gap-2 py-3 pl-3 pr-16 text-sm font-semibold text-blue-950">
              <ChevronRight className="size-4 shrink-0 text-blue-600 group-open:rotate-90" />
              <span>{item.title}{item.description ? <span className="mt-1 block text-xs font-normal text-slate-500">{item.description}</span> : null}</span>
            </summary>
            <div className="space-y-3 border-t border-slate-100 p-4 text-sm">
              {groupPlaylistSessionsByService(item.serviceCount, item.sessions).map((service) => (
                <section key={service.serviceNumber}>
                  <h3 className="font-bold text-blue-700">{service.label}</h3>
                  {service.sessions.map((session) => (
                    <div key={session.id} className="mt-2">
                      <h4 className="font-semibold">{session.name}</h4>
                      <ol className="list-decimal space-y-2 pl-5 marker:text-slate-400">
                        {session.songs.map((song, index) => (
                          <li key={index}>{song.title}
                            <span className="block text-xs text-slate-500">{[song.artist, song.keySignature, song.assignedSinger].filter(Boolean).join(" · ")}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                  {!service.sessions.some((session) => session.songs.length) ? <p>No songs yet.</p> : null}
                </section>
              ))}
            </div>
          </details>
          <button aria-label={`Download ${item.title} as an image`} disabled={downloading !== null} onClick={() => download(item)}
            className="absolute right-2 top-2.5 grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
            {downloading === item.id ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
          </button>
        </article>
      ))}
      {results && !results.total ? <p className="py-6 text-center text-sm text-slate-600">{query ? "No matching playlists." : "No playlists yet."}</p> : null}
      {results && pages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>Showing {(page - 1) * 5 + 1}–{(page - 1) * 5 + results.items.length} of {results.total}</span>
          <div className="flex items-center gap-2">
            <button aria-label="Previous page" disabled={page === 1} onClick={() => changePage(page - 1)} className="grid size-11 place-items-center rounded-xl bg-white disabled:opacity-40"><ChevronLeft className="size-4" /></button>
            Page {page} of {pages}
            <button aria-label="Next page" disabled={page === pages} onClick={() => changePage(page + 1)} className="grid size-11 place-items-center rounded-xl bg-white disabled:opacity-40"><ChevronRight className="size-4" /></button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
