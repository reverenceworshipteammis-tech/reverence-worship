import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ListMusic, LoaderCircle, Minus, Plus, Trash2, X } from "lucide-react";
import { downloadPlaylistImage, type PlaylistSummary } from "@/lib/playlist-image";
import { playlistDisplayGroups, MAX_PLAYLIST_SERVICES } from "@/lib/playlist-rules";
import { MobileMusicRow } from "./mobile-music-row";
import { PlaylistActions } from "./playlist-actions";
import { PlaylistSongEditor, type DraftSong } from "./playlist-song-editor";
import { MobileSearch } from "./mobile-search";
import { HymnPicker } from "./hymn-picker";

type Results = { total: number; items: PlaylistSummary[] };
const DEFAULT_SERVICE_COUNT = 2;

// Index zero holds the single playlist-wide hymn list.
const SHARED = 0;

function defaultSongLists(): DraftSong[][] {
  return Array.from({ length: DEFAULT_SERVICE_COUNT + 1 }, () => []);
}

function isResults(value: unknown): value is Results {
  return Boolean(value && typeof value === "object"
    && "total" in value && typeof value.total === "number"
    && "items" in value && Array.isArray(value.items));
}

export function MobilePlaylists({ request, onSongSelect, canManagePlaylists, canDeletePlaylists, onSongsCreated }: {
  onSongsCreated: () => void;
  request: (path: string, options?: RequestInit) => Promise<unknown>;
  onSongSelect: (song: PlaylistSummary["sessions"][number]["songs"][number]) => void;
  canManagePlaylists: boolean;
  canDeletePlaylists: boolean;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [viewing, setViewing] = useState<PlaylistSummary | null>(null);
  const [downloadingImage, setDownloadingImage] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingPlaylistId, setEditingPlaylistId] = useState<number | null>(null);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [serviceCount, setServiceCount] = useState(DEFAULT_SERVICE_COUNT);
  const [countInput, setCountInput] = useState<string | null>(null);
  const [activeService, setActiveService] = useState(1);
  const [songLists, setSongLists] = useState(defaultSongLists);
  const [originalName, setOriginalName] = useState<string | null>(null);
  const renaming = originalName !== null;
  const [sectionTitles, setSectionTitles] = useState<string[]>([]);
  const sectionNumbers = Array.from({ length: serviceCount }, (_, i) => i + 1).concat(SHARED);
  const activeLabel = sectionTitles[activeService]?.trim() || (activeService === SHARED ? "Hymns" : "Service " + activeService);
  const previewGroups = viewing ? playlistDisplayGroups(viewing.serviceCount, viewing.sessions, viewing.sectionTitles) : [];

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query.trim(), page: String(page) });
        const data = await request("/api/mobile/playlists?" + params, { signal: controller.signal });
        if (!controller.signal.aborted) {
          if (!isResults(data)) throw new Error("Invalid playlist response.");
          setResults(data);
        }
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

  function changeServiceCount(nextCount: number) {
    setCountInput(null);
    if (!Number.isInteger(nextCount) || nextCount < 1 || nextCount > MAX_PLAYLIST_SERVICES || nextCount === serviceCount) return;
    const removesWork = sectionTitles.slice(nextCount + 1).some((title) => title.trim()) || songLists.slice(nextCount + 1).some((songs) =>
      songs.some((song) => song.title.trim() || song.keySignature || song.assignedSinger));
    if (removesWork && !window.confirm("Remove the extra services and their songs?")) return;
    setSongLists((current) => Array.from({ length: nextCount + 1 }, (_, i) => current[i] ?? []));
    setSectionTitles((current) => Array.from({ length: nextCount + 1 }, (_, i) => current[i] ?? ""));
    setServiceCount(nextCount);
    setActiveService((current) => Math.min(current, nextCount));
    setCreateError("");
  }

  function removeSession() {
    if (activeService === SHARED || serviceCount <= 1 || createBusy) return;
    const count = songLists[activeService].filter((song) => song.title.trim()).length;
    const message = `Remove "${activeLabel}" (${count} ${count === 1 ? "song" : "songs"}) from this playlist? Songs will stay in the library.`;
    if (!window.confirm(message)) return;

    setSongLists((lists) => lists.filter((_, index) => index !== activeService));
    setSectionTitles((titles) => titles.filter((_, index) => index !== activeService));
    setServiceCount(serviceCount - 1);
    setActiveService(Math.min(activeService, serviceCount - 1));
    setCountInput(null);
    setOriginalName(null);
    setCreateError("");
  }

  function updateSongs(songs: DraftSong[]) {
    setCreateError("");
    setSongLists((current) => current.map((list, i) => i === activeService ? songs : list));
  }

  async function createPlaylist(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createBusy) return;
    for (const [number, songs] of songLists.entries()) {
      if (number === SHARED) continue;
      const missingTitle = songs.findIndex((song) => !song.title.trim() && song.assignedSinger.trim());
      if (missingTitle >= 0) {
        setActiveService(number);
        setCreateError("Enter a title for song " + (missingTitle + 1) + " or clear its leader.");
        return;
      }
      const titles = songs.map((song) => song.title.trim().toLowerCase()).filter(Boolean);
      const tooLong = titles.some((title) => title.length > 300);
      if (tooLong || new Set(titles).size !== titles.length) {
        setActiveService(number);
        setCreateError(tooLong ? "Shorten titles to 300 characters." : "Remove duplicate titles in this list.");
        return;
      }
    }
    const draft = songLists.slice(1).map((songs, index) => ({
      serviceNumber: index + 1, name: "", songs,
    }));
    // Storage requires a valid service number even for the standalone Hymns section.
    if (songLists[SHARED].length) {
      draft.push({ serviceNumber: serviceCount, name: "Hymns", songs: songLists[SHARED] });
    }
    setCreateBusy(true);
    setCreateError("");
    try {
      const savePath = editingPlaylistId
        ? `/api/mobile/playlists?id=${editingPlaylistId}`
        : "/api/mobile/playlists";
      const data = await request(savePath, {
        method: editingPlaylistId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: playlistTitle.trim(),
          serviceCount,
          byTitle: true,
          sectionTitles: sectionTitles.map((title) => title.trim()),
          sessions: draft.map((session) => ({
            serviceNumber: session.serviceNumber,
            name: session.name,
            songAssignments: session.songs.filter((song) => song.title.trim()).map((song) => ({
              songId: session.name === "Hymns" ? song.id : undefined,
              title: song.title.trim(),
              keySignature: song.keySignature,
              assignedSinger: song.assignedSinger,
            })),
          })),
        }),
      });
      if (!data || typeof data !== "object" || !("message" in data) || typeof data.message !== "string") {
        throw new Error("Invalid playlist creation response.");
      }
      if ("songsCreated" in data && data.songsCreated) onSongsCreated();
      setCreateSuccess(data.message);
      setCreateOpen(false);
      setEditingPlaylistId(null);
      setPlaylistTitle("");
      setServiceCount(DEFAULT_SERVICE_COUNT);
      setActiveService(1);
      setSongLists(defaultSongLists());
      setPage(1);
      setQuery("");
      setRetry((current) => current + 1);
    } catch (reason) {
      setCreateError(reason instanceof Error ? reason.message : "Unable to create playlist.");
    } finally {
      setCreateBusy(false);
    }
  }

  function startCreate() {
    setSectionTitles(Array(DEFAULT_SERVICE_COUNT + 1).fill(""));
    setCreateError("");
    setCreateSuccess("");
    setPlaylistTitle("");
    setServiceCount(DEFAULT_SERVICE_COUNT);
    setActiveService(1);
    setSongLists(defaultSongLists());
    setCountInput(null);
    setOriginalName(null);
    setEditingPlaylistId(null);
    setCreateOpen(true);
  }

  function startEdit(item: PlaylistSummary) {
    const nextSongLists = Array.from({ length: item.serviceCount + 1 }, () => [] as DraftSong[]);
    for (const session of item.sessions) {
      const serviceIndex = session.name.trim().toLowerCase() === "hymns" ? SHARED : session.serviceNumber;
      const target = nextSongLists[serviceIndex];
      if (!target) continue;
      for (const song of session.songs) {
        if (target.some((existing) => existing.id === song.id)) continue;
        target.push({
          id: song.id,
          title: song.title,
          keySignature: song.keySignature ?? "",
          assignedSinger: song.assignedSinger ?? "",
        });
      }
    }

    setCreateError("");
    setCreateSuccess("");
    setPlaylistTitle(item.title);
    setServiceCount(item.serviceCount);
    setCountInput(null);
    setActiveService(1);
    setSongLists(nextSongLists);
    setSectionTitles(Array.from({ length: item.serviceCount + 1 }, (_, index) => item.sectionTitles?.[index] ?? ""));
    setOriginalName(null);
    setEditingPlaylistId(item.id);
    setCreateOpen(true);
  }

  async function deletePlaylist(item: PlaylistSummary) {
    const data = await request(`/api/mobile/playlists?id=${item.id}`, { method: "DELETE" });
    if (!data || typeof data !== "object" || !("message" in data) || typeof data.message !== "string") {
      throw new Error("Invalid playlist deletion response.");
    }
    setCreateSuccess(data.message);
    setViewing((current) => current?.id === item.id ? null : current);
    setRetry((current) => current + 1);
    if (results && results.items.length === 1 && page > 1) setPage((current) => Math.max(1, current - 1));
  }

  async function downloadViewedPlaylist() {
    if (!viewing || downloadingImage) return;
    setDownloadingImage(true);
    setDownloadError("");
    try {
      await downloadPlaylistImage(viewing);
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : "Unable to download the playlist image.");
    } finally {
      setDownloadingImage(false);
    }
  }

  const pages = Math.ceil((results?.total ?? 0) / 5);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
        <MobileSearch label="Search playlists" value={query} onChange={(value) => { setQuery(value); changePage(1); }} />
        {canManagePlaylists ? (
          <button type="button" aria-label="New playlist" onClick={startCreate} className="inline-flex items-center gap-1.5 rounded-2xl bg-blue-600 px-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:bg-blue-800 sm:px-4">
            <Plus aria-hidden className="size-4" />
            New<span className="hidden sm:inline">playlist</span>
          </button>
        ) : null}
      </div>
      {createSuccess ? <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{createSuccess}</p> : null}
      {error ? <p role="alert" className="text-sm text-rose-700">{error} {!results && (
        <button className="font-semibold underline" onClick={() => { setError(""); setRetry(retry + 1); }}>Retry</button>
      )}</p> : null}
      {!results && !error ? <p role="status" className="text-center text-sm text-slate-600">Loading playlists…</p> : null}
      {results && results.total > 0 ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {results.items.map((item) => {
            const songs = playlistDisplayGroups(item.serviceCount, item.sessions)
              .flatMap((group) => group.sessions)
              .reduce((sum, session) => sum + session.songs.length, 0);
            return (
              <MobileMusicRow
                key={item.id}
                id={item.id}
                title={item.title}
                icon={ListMusic}
                onOpen={() => { setDownloadError(""); setViewing(item); }}
                actions={canManagePlaylists || canDeletePlaylists ? (
                  <PlaylistActions
                    title={item.title}
                    onEdit={canManagePlaylists ? () => startEdit(item) : undefined}
                    onDelete={canDeletePlaylists ? () => deletePlaylist(item) : undefined}
                  />
                ) : undefined}
              >
                {item.description ? <span className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item.description}</span> : null}
                <span className="mt-1 block text-xs text-slate-500">
                  {songs} {songs === 1 ? "song" : "songs"} · {item.serviceCount} {item.serviceCount === 1 ? "service" : "services"}
                </span>
              </MobileMusicRow>
            );
          })}
        </ul>
      ) : null}
      {results && !results.total ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-center">
          <ListMusic aria-hidden className="mx-auto mb-3 size-7 text-blue-600" />
          <p role="status" className="text-sm font-semibold text-blue-950">{query ? "No matching playlists" : "No playlists yet"}</p>
          {query ? (
            <button type="button" className="text-sm font-semibold text-blue-600 hover:underline" onClick={() => { setQuery(""); changePage(1); }}>Clear search</button>
          ) : null}
        </div>
      ) : null}
      {results && pages > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>{(page - 1) * 5 + 1}–{(page - 1) * 5 + results.items.length} of {results.total}</span>
          <div className="flex items-center gap-2">
            <button aria-label="Previous page" disabled={page === 1} onClick={() => changePage(page - 1)} className="grid size-11 place-items-center rounded-xl border border-slate-200 bg-white text-blue-700 enabled:hover:bg-blue-50 disabled:opacity-40"><ChevronLeft className="size-4" /></button>
            Page {page} of {pages}
            <button aria-label="Next page" disabled={page === pages} onClick={() => changePage(page + 1)} className="grid size-11 place-items-center rounded-xl border border-slate-200 bg-white text-blue-700 enabled:hover:bg-blue-50 disabled:opacity-40"><ChevronRight className="size-4" /></button>
          </div>
        </div>
      ) : null}
      {createOpen ? (
        <div role="dialog" aria-modal="true" aria-label="Create new playlist" className="fixed inset-0 z-[55] flex items-end justify-center bg-slate-950/40 backdrop-blur-sm sm:items-center sm:p-4">
          <form onSubmit={createPlaylist} className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
            <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <h2 className="text-base font-bold text-blue-950">{editingPlaylistId ? "Edit playlist" : "New playlist"}</h2>
              <button type="button" disabled={createBusy} aria-label="Close playlist form" onClick={() => setCreateOpen(false)} className="grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                <X className="size-5" />
              </button>
            </header>
            <fieldset disabled={createBusy} className="min-h-0 min-w-0 space-y-5 overflow-y-auto overscroll-contain p-5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-1">
                <label htmlFor="playlist-name" className="text-sm font-semibold text-slate-700">Playlist name</label>
                <label htmlFor="playlist-services" className="text-sm font-semibold text-slate-700">
                  <span className="max-[420px]:sr-only">Number of services</span>
                  <span aria-hidden className="min-[420px]:hidden">Services</span>
                </label>
                <input id="playlist-name" required maxLength={300} value={playlistTitle} onChange={(event) => setPlaylistTitle(event.target.value)} placeholder="Sunday Service" className="min-w-0 self-stretch rounded-xl border border-slate-200 px-3 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" />
                <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50">
                  <button type="button" aria-label="Remove one service" disabled={serviceCount === 1}
                    onClick={() => changeServiceCount(serviceCount - 1)} className="grid size-11 place-items-center text-blue-700 disabled:text-slate-300">
                    <Minus className="size-4" />
                  </button>
                  <input id="playlist-services" inputMode="numeric" maxLength={2} value={countInput ?? serviceCount}
                    className="h-11 w-12 border-x border-slate-200 bg-white text-center font-semibold text-blue-950"
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (!/^\d{0,2}$/.test(value)) return;
                      if (Number(value) > serviceCount && Number(value) <= MAX_PLAYLIST_SERVICES) changeServiceCount(Number(value));
                      else setCountInput(value);
                    }}
                    onBlur={() => changeServiceCount(Number(countInput ?? serviceCount))}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                    }} />
                  <button type="button" aria-label="Add one service" disabled={serviceCount >= MAX_PLAYLIST_SERVICES}
                    onClick={() => changeServiceCount(serviceCount + 1)} className="grid size-11 place-items-center text-blue-700 disabled:text-slate-300">
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
              {countInput !== null && (Number(countInput) < 1 || Number(countInput) > MAX_PLAYLIST_SERVICES) ? (
                <p role="status" className="text-xs text-slate-600">Choose 1 to {MAX_PLAYLIST_SERVICES} services.</p>
              ) : null}
              <div role="group" aria-label="Choose section"
                className={serviceCount === 1 ? "grid grid-cols-2 gap-2" : "grid grid-cols-3 gap-2"}>
                {sectionNumbers.map((number) => {
                  const count = songLists[number].filter((song) => song.title.trim()).length;
                  const selected = activeService === number;
                  const label = sectionTitles[number]?.trim() || (number === SHARED ? "Hymns" : "Service " + number);
                  return (
                    <div key={number} className="relative min-w-0">
                      <button type="button" aria-pressed={selected} onClick={() => setActiveService(number)}
                        className="flex h-full min-h-20 w-full flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 px-1 pt-5 pb-2 text-sm font-semibold text-slate-700 hover:border-blue-300 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white">
                        <span className="max-w-full [overflow-wrap:anywhere]">{label}</span>
                        <span className="text-xs font-normal">{count} {count === 1 ? "song" : "songs"}</span>
                      </button>
                      {selected && (
                        <button type="button" aria-label={"Rename " + label} title="Rename section" aria-expanded={renaming}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => setOriginalName(renaming ? null : sectionTitles[number])}
                          className="absolute top-0 right-0 flex size-11 items-start justify-end rounded-xl pt-2 pr-2.5 focus-visible:ring-2 focus-visible:ring-white">
                          <span aria-hidden className="size-2 rounded-full bg-white ring-2 ring-white/15" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {renaming && (
                  <label key={activeService} className="col-span-full grid gap-1 text-xs font-semibold text-slate-600">
                    Section name
                    <input autoFocus maxLength={60} value={sectionTitles[activeService]}
                      placeholder={activeService === SHARED ? "Hymns" : "Service " + activeService}
                      className="min-h-11 min-w-0 rounded-xl border border-blue-300 px-3 font-normal text-slate-900"
                      onFocus={(event) => event.target.select()}
                      onBlur={() => setOriginalName(null)}
                      onChange={(event) => {
                        const value = event.target.value;
                        setSectionTitles((current) => current.map((title, i) => i === activeService ? value : title));
                      }}
                      onKeyDown={(event) => {
                        if (event.nativeEvent.isComposing) return;
                        if (event.key === "Enter" || event.key === "Escape") {
                          event.preventDefault();
                          if (event.key === "Escape") {
                            setSectionTitles((current) => current.map((title, i) => i === activeService ? originalName : title));
                          }
                          event.currentTarget.blur();
                        }
                      }} />
                  </label>
                )}
              </div>
              <section className="space-y-3" aria-label={activeLabel}>
                {activeService !== SHARED && serviceCount > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-semibold text-blue-950">{activeLabel}</h3>
                    <button type="button" onClick={removeSession}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100">
                      <Trash2 className="size-4" aria-hidden /> Remove session
                    </button>
                  </div>
                )}
                {activeService === SHARED ? (
                  <HymnPicker request={request} songs={songLists[SHARED]} onChange={updateSongs} />
                ) : (
                  <PlaylistSongEditor key={`${serviceCount}-${activeService}`} songs={songLists[activeService]} onChange={updateSongs} />
                )}
              </section>
            </fieldset>
            {createError ? <p role="alert" className="max-h-24 shrink-0 overflow-y-auto bg-rose-50 px-4 py-2 text-sm text-rose-800 [overflow-wrap:anywhere]">{createError}</p> : null}
            <fieldset disabled={createBusy} className="flex min-w-0 shrink-0 justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3">
              <button type="button" disabled={createBusy} onClick={() => setCreateOpen(false)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={createBusy || !playlistTitle.trim()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white disabled:opacity-50">
                {createBusy ? <LoaderCircle className="size-4 animate-spin" /> : null}
                {createBusy ? (editingPlaylistId ? "Saving…" : "Creating…") : editingPlaylistId ? "Save changes" : "Create playlist"}
              </button>
            </fieldset>
          </form>
        </div>
      ) : null}
      {viewing ? (
        <div role="dialog" aria-modal="true" aria-label={viewing.title} className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
            <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <h2 className="min-w-0 flex-1 text-base font-bold uppercase text-blue-950 [overflow-wrap:anywhere]">{viewing.title}</h2>
              <button type="button" aria-label="Download playlist image" title="Download playlist image"
                aria-busy={downloadingImage} disabled={downloadingImage}
                onClick={() => void downloadViewedPlaylist()}
                className="grid size-11 shrink-0 place-items-center rounded-full text-blue-700 hover:bg-blue-50 disabled:opacity-60">
                {downloadingImage ? <LoaderCircle aria-hidden className="size-5 animate-spin" /> : <Download aria-hidden className="size-5" />}
              </button>
              <button type="button" aria-label="Close playlist" onClick={() => { setViewing(null); setDownloadError(""); }} className="grid size-9 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100">
                <X className="size-5" />
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
              {downloadError ? <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{downloadError}</p> : null}
              {viewing.sessions.length ? previewGroups.map((service) => (
                <section key={service.serviceNumber}>
                  <h3 className="mb-2 rounded-full bg-blue-950 px-4 py-2 text-center text-sm font-bold uppercase tracking-wide text-white [overflow-wrap:anywhere]">
                    {service.label}
                  </h3>
                  <div className="space-y-4">
                    {service.sessions.filter((session) => session.name.trim() || session.songs.length).map((session) => (
                      <div key={session.id}>
                        {session.name.trim() ? (
                          <h4 className="mb-2 rounded-full bg-amber-100 px-4 py-1.5 text-center text-xs font-bold uppercase tracking-wide text-amber-950 ring-1 ring-amber-200">
                            {session.name}
                          </h4>
                        ) : null}
                        {session.songs.length ? (
                          <div className="space-y-2">
                            {session.songs.map((song, index) => (
                              <button
                                key={`${session.id}-${index}-${song.title}`}
                                type="button"
                                onClick={() => { setViewing(null); onSongSelect(song); }}
                                className="w-full rounded-xl border border-slate-200 px-3 py-3 text-left transition hover:border-blue-300 hover:bg-blue-50/60"
                              >
                                <span className="block text-sm font-semibold text-slate-800 [overflow-wrap:anywhere]">
                                  {index + 1}. {song.title}
                                  {song.assignedSinger?.trim() ? <span className="font-medium text-slate-600"> ({song.assignedSinger.trim()})</span> : null}
                                </span>
                                {song.keySignature ? (
                                  <span className="mt-1 block text-xs text-slate-500">Key: {song.keySignature}</span>
                                ) : null}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-400">No songs assigned</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )) : (
                <p className="py-10 text-center text-sm text-slate-500">No songs in this playlist</p>
              )}
            </div>
            <footer className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-4">
              <button type="button" onClick={() => setViewing(null)} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">
                Close
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}
