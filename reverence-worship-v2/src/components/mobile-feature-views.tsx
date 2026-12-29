"use client";

import { MobileContributions } from "./mobile-contributions";
import { MobileMusicRow } from "./mobile-music-row";
import { MobilePlaylists } from "./mobile-playlists";
import { MobileSearch } from "./mobile-search";
import { useEffect, useRef, useState } from "react";
import { BarChart3, Bell, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, ExternalLink, FileText, Gavel, HandCoins, ListMusic, LoaderCircle, Mail, Music, Pencil, Plus, Receipt, ShieldCheck, Trash2, X, XCircle } from "lucide-react";
import type { mobileVisibleFeatures } from "@/lib/mobile-access";

export type AdminDashboardSummary = {
  admin: boolean;
  tabs: Array<{ key: string; title: string; page: string; description: string }>;
  cards: Array<{ key: string; value: number; label: string }>;
};

export type AnnouncementItem = {
  id: number;
  title: string;
  content: string;
  priority: string;
  date?: string;
  status?: string;
  created_at?: string;
  scheduled_date?: string | null;
  expiry_date?: string | null;
  read_count?: number;
  delivered_count?: number;
  read_rate?: number;
  readers?: Array<{ id: number; name: string; email: string; read_at: string }>;
  emailSent?: boolean;
};

export type SongItem = {
  id: number;
  title: string;
  artist: string | null;
  tempo: number | null;
  youtube_url: string | null;
  lyrics?: string | null;
  archived?: boolean;
};

export type AdminFinanceData = {
  payments: Array<{ id: number; member: string; amount: number; date: string; method: string; year: number }>;
  events: Array<{ id: number; title: string; description: string | null; goal_amount: number; suggested_amount: number; start_date: string; end_date: string | null }>;
  contributions: Array<{ id: number; member: string; annual_amount: number; status: string; year: number }>;
  expenses: Array<{ id: number; category: string | null; description: string | null; amount: number; date: string | null; status: string; year: number }>;
};

export function MobileUsersView({ token }: { token: string | null }) {
  const [users, setUsers] = useState<Array<{ id: number; name: string; email: string; status: string; roles: string[] }>>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [roles, setRoles] = useState<Array<{ id: number; displayName: string }>>([]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch("/api/mobile/admin/users", {
      cache: "no-store",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then(async (response) => {
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.message || `Unable to load users (${response.status}).`);
        return result;
      })
      .then((result) => { if (active) { setUsers(result?.users ?? []); setStats(result?.stats ?? {}); setRoles(result?.roles ?? []); } })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load users.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);
  const visible = users.filter((user) => (!roleFilter || user.roles.includes(roleFilter)) && `${user.name} ${user.email} ${user.roles.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase()));
  const statCards = [["total", "Total users"], ["active", "Active"], ["inactive", "Inactive"], ["male", "Male"], ["female", "Female"], ["permanent", "Permanent"]] as const;
  return <div className="space-y-4"><div className="flex items-center justify-between"><div><h2 className="text-base font-bold text-slate-900">User Management</h2><p className="mt-1 text-xs text-slate-500">Review member accounts and assigned roles.</p></div><span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700">{users.length} users</span></div><MobileSearch label="Search users" value={query} onChange={setQuery} />{error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : loading ? <p className="text-center text-sm text-slate-500">Loading users…</p> : <div className="grid gap-2">{visible.map((user) => <article key={user.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><b className="block truncate text-sm text-slate-900">{user.name}</b><p className="mt-0.5 truncate text-xs text-slate-500">{user.email}</p></div><span className={`rounded-full px-2 py-1 text-[10px] font-bold capitalize ${user.status === "active" ? "bg-emerald-100 text-emerald-700" : user.status === "pending" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{user.status}</span></div><div className="mt-2 flex flex-wrap gap-1">{user.roles.map((role) => <span key={role} className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700">{role}</span>)}</div></article>)}{!visible.length ? <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">No users found.</p> : null}</div>}</div>;
}

type Features = ReturnType<typeof mobileVisibleFeatures>;

export function MobileWorkspaceView({
  features,
  summary,
  onOpenTab,
}: {
  features: Features;
  summary: AdminDashboardSummary | null;
  onOpenTab: (tab: "discipline" | "permission" | "announcements" | "music" | "finance" | "forms") => void;
}) {
  const webModules = [
    { show: features.contributions, label: "My contributions", href: "/admin/contributions", copy: "Full contribution history and giving tools." },
    { show: features.forms, label: "Forms and results", href: "/admin/forms", copy: "Access your forms in the web portal." },
    { show: true, label: "Community", href: "/admin/community", copy: "Open the full conversation and chat tools." },
    { show: features.family, label: "My family", href: "/admin/family", copy: "Family members and shared activities." },
    { show: features.disciplineDpt, label: "Discipline tools", href: "/admin/discipline", copy: "Full attendance and discipline administration." },
    { show: features.musicDpt || features.playlists, label: "Music library", href: features.musicDpt ? "/admin/music" : "/admin/music?tab=playlist", copy: "Playlists, songs and worship teams." },
    { show: features.financeDpt, label: "Finance tools", href: "/admin/finance", copy: "Manage payments and financial reports." },
    { show: features.announcementsManage, label: "Manage announcements", href: "/admin/announcements", copy: "Manage published announcements." },
    { show: features.usersDpt, label: "User Management", href: "/admin/users", copy: "Approve, edit roles, and manage member accounts." },
    { show: features.probationDpt, label: "Probation Monitoring", href: "/admin/probation", copy: "Track probation milestones and approvals." },
    { show: features.socialDpt, label: "Social Fellowship DPT", href: "/admin/social-fellowship", copy: "Families, members, and fellowship tasks." },
    { show: features.intercessionDpt, label: "Intercession DPT", href: "/admin/intercession", copy: "Build forms, review submissions, and reports." },
    { show: features.actionPlans, label: "Action Plans", href: "/admin/action-plans", copy: "Department action plans and task progress." },
    { show: features.permissionsManager, label: "Permission Manager", href: "/admin/permissions", copy: "Configure roles and page/feature permissions." },
    { show: features.settings, label: "System Settings", href: "/admin/settings", copy: "Notifications, periods, and app settings." },
    { show: features.parent, label: "Parent Dashboard", href: "/admin/parent", copy: "View linked family member activity." },
  ].filter((item) => item.show);

  const mobileActions = [
    { show: features.disciplineDpt, tab: "discipline" as const, title: "Discipline", copy: "Attendance sessions and discipline records.", icon: <Gavel className="size-5" /> },
    { show: features.disciplineDpt, tab: "permission" as const, title: "Permission Requests", copy: "Review, approve, reject, or create requests.", icon: <ClipboardList className="size-5" /> },
    { show: features.announcementsManage || features.announcements, tab: "announcements" as const, title: "Announcements", copy: features.announcementsManage ? "View and publish announcements." : "Read team announcements.", icon: <Bell className="size-5" /> },
    { show: features.musicDpt || features.playlists, tab: "music" as const, title: "Music", copy: features.manageSongs ? "Browse songs and add new ones." : "View worship songs and playlists.", icon: <Music className="size-5" /> },
    { show: features.financeDpt || features.contributions, tab: "finance" as const, title: features.financeDpt ? "Finance Overview" : "My Contributions", copy: features.financeDpt ? "Recent payments and active events." : "Track your annual commitments and payments.", icon: <HandCoins className="size-5" /> },
    { show: features.intercessionDpt || features.forms, tab: "forms" as const, title: features.intercessionDpt ? "Intercession & Spiritual Action Plans" : "Forms", copy: features.intercessionDpt ? "Build forms, review submissions, and manage spiritual action plans." : "View active forms and submission status.", icon: <FileText className="size-5" /> },
  ].filter((item) => item.show);

  return (
    <div className="space-y-5">
      {summary?.cards.length ? (
        <section className="grid grid-cols-2 gap-2.5">
          {summary.cards.map((card) => (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                if (card.key === "users") window.location.assign("/admin/users");
                else if (card.key === "discipline") onOpenTab("permission");
                else if (card.key === "announcements") onOpenTab("announcements");
                else if (card.key === "music") onOpenTab("music");
                else if (card.key === "finance") onOpenTab("finance");
                else if (card.key === "intercession") {
                  if (features.forms) onOpenTab("forms");
                  else window.location.assign("/admin/intercession");
                }
              }}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300"
            >
              <p className="text-2xl font-extrabold text-blue-700">{card.value}</p>
              <p className="mt-1 text-xs font-semibold text-slate-600">{card.label}</p>
            </button>
          ))}
        </section>
      ) : null}

      <section>
        <h2 className="text-sm font-bold text-slate-900">Mobile tools for your role</h2>
        <div className="mt-2.5 grid gap-2.5">
          {mobileActions.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => onOpenTab(item.tab)}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm hover:border-blue-300"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700">
                {item.icon}
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-sm text-slate-900">{item.title}</b>
                <span className="block text-xs text-slate-500">{item.copy}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-slate-400" />
            </button>
          ))}
        </div>
      </section>

      {webModules.length ? (
        <section>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <ShieldCheck className="size-4 text-blue-600" />
            Web portal
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            These tools may require your website sign-in.
          </p>
          <div className="mt-2.5 grid gap-2">
            {webModules.map((mod) => (
              <a
                key={mod.href}
                href={mod.href}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left hover:bg-blue-50/50"
              >
                <span className="min-w-0 flex-1">
                  <b className="block text-xs font-bold text-slate-900">{mod.label}</b>
                  <span className="block text-[11px] text-slate-500">{mod.copy}</span>
                </span>
                <ExternalLink className="size-4 shrink-0 text-blue-600" />
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function MobileAnnouncementsView({
  canCreate,
  items,
  busy,
  onCreate,
  onAction,
  onUpdate,
  token,
}: {
  canCreate: boolean;
  items: AnnouncementItem[];
  busy: boolean;
  onCreate: (data: { title: string; content: string; priority: "normal" | "high" | "urgent"; status: "active" | "scheduled" | "draft"; scheduledDate?: string; expiryDate?: string; targetType: "all" | "roles" | "users" | "filters"; targetRoles: number[]; targetUsers: number[]; targetAudience?: string }) => Promise<boolean>;
  onAction: (id: number, action: "publish" | "unpublish" | "email" | "delete") => Promise<boolean>;
  onUpdate: (id: number, data: { title: string; content: string; priority: "normal" | "high" | "urgent"; status: "active" | "scheduled" | "draft"; scheduledDate?: string; expiryDate?: string }) => Promise<boolean>;
  token: string | null;
}) {
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [status, setStatus] = useState<"active" | "scheduled" | "draft">("active");
  const [scheduledDate, setScheduledDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [targetType, setTargetType] = useState<"all" | "roles" | "users" | "filters">("all");
  const [roles, setRoles] = useState<Array<{ id: number; displayName: string }>>([]);
  const [users, setUsers] = useState<Array<{ id: number; name: string; email: string; status?: string }>>([]);
  const [targetRoles, setTargetRoles] = useState<number[]>([]);
  const [targetUsers, setTargetUsers] = useState<number[]>([]);
  const [filterStatus, setFilterStatus] = useState("active");
  const [recipientSearch, setRecipientSearch] = useState("");
  useEffect(() => {
    if (!token || !canCreate) return;
    fetch("/api/mobile/admin/announcements", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then((response) => response.json()).then((data) => { setRoles(data.roles ?? []); setUsers(data.users ?? []); }).catch(() => undefined);
  }, [canCreate, token]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const visibleItems = items.filter((item) => [item.title, item.content].some((text) => text.toLowerCase().includes(query.trim().toLowerCase())) && (statusFilter === "all" || item.status === statusFilter));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resolvedUsers = targetType === "filters" ? users.filter((user) => !user.status || user.status === filterStatus).map((user) => user.id) : targetUsers;
    const payload = { title: title.trim(), content: content.trim(), priority, status, scheduledDate: scheduledDate || undefined, expiryDate: expiryDate || undefined };
    const ok = editingId ? await onUpdate(editingId, payload) : await onCreate({ ...payload, targetType, targetRoles, targetUsers: resolvedUsers, targetAudience: targetType === "filters" ? `Account status: ${filterStatus}` : undefined });
    if (ok) {
      setTitle("");
      setContent("");
      setPriority("normal");
      setStatus("active");
      setScheduledDate("");
      setExpiryDate("");
      setTargetType("all");
      setTargetRoles([]);
      setTargetUsers([]);
      setRecipientSearch("");
      setEditingId(null);
      setOpen(false);
    }
  }

  return (
    <div className="space-y-4">
      {canCreate ? (
        <div>
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white"
          >
            <Plus className="size-3.5" />
            {open ? "Close form" : "Compose"}
          </button>
          {open ? (
            <form onSubmit={submit} className="mt-3 grid gap-3 rounded-2xl border border-blue-100 bg-slate-50 p-4">
              <label className="grid gap-1 text-xs font-semibold">
                Title
                <input
                  required
                  minLength={2}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                To
                <select value={targetType} onChange={(event) => setTargetType(event.target.value as typeof targetType)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"><option value="all">All Users</option><option value="roles">Select Roles</option><option value="users">Select Users</option><option value="filters">Filter Users</option></select>
              </label>
              {targetType === "roles" ? <div className="grid gap-2"><span className="text-xs font-semibold">Select roles</span><input value={recipientSearch} onChange={(event) => setRecipientSearch(event.target.value)} placeholder="Search roles..." className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm" /><div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white">{roles.filter((role) => role.displayName.toLowerCase().includes(recipientSearch.toLowerCase())).map((role) => <label key={role.id} className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0"><input type="checkbox" checked={targetRoles.includes(role.id)} onChange={() => setTargetRoles((current) => current.includes(role.id) ? current.filter((id) => id !== role.id) : [...current, role.id])} />{role.displayName}</label>)}</div></div> : null}
              {targetType === "users" ? <div className="grid gap-2"><span className="text-xs font-semibold">Select users</span><input value={recipientSearch} onChange={(event) => setRecipientSearch(event.target.value)} placeholder="Search users..." className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm" /><div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white">{users.filter((user) => `${user.name} ${user.email}`.toLowerCase().includes(recipientSearch.toLowerCase())).map((user) => <label key={user.id} className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0"><input type="checkbox" checked={targetUsers.includes(user.id)} onChange={() => setTargetUsers((current) => current.includes(user.id) ? current.filter((id) => id !== user.id) : [...current, user.id])} /><span><b className="block">{user.name}</b><small className="text-slate-500">{user.email}</small></span></label>)}</div></div> : null}
              {targetType === "filters" ? <label className="grid gap-1 text-xs font-semibold">Filter by account status<select value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"><option value="active">Active users</option><option value="pending">Pending users</option><option value="inactive">Inactive users</option></select></label> : null}
              <label className="grid gap-1 text-xs font-semibold">
                Priority
                <select
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as "normal" | "high" | "urgent")}
                  className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                >
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Message
                <textarea
                  required
                  minLength={2}
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  className="min-h-24 rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                />
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3"><label className="grid gap-1 text-xs font-semibold">Status<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"><option value="active">Active</option><option value="scheduled">Scheduled</option><option value="draft">Draft</option></select></label><label className="grid gap-1 text-xs font-semibold">Schedule date<input type="date" value={scheduledDate} onChange={(event) => setScheduledDate(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm" /></label><label className="grid gap-1 text-xs font-semibold">Expiry date<input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm" /></label></div>
              <button disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
                Publish
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3">
        <div className="grid grid-cols-[1fr_auto] gap-2"><MobileSearch label="Search announcements" value={query} onChange={setQuery} /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600"><option value="all">All status</option><option value="active">Active</option><option value="scheduled">Scheduled</option><option value="draft">Draft</option><option value="archived">Archived</option></select></div>
        {query && !visibleItems.length ? <p role="status">No matching announcements.</p> : null}
        {visibleItems.map((item) => (
          <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${item.priority === "urgent" ? "bg-rose-100 text-rose-700" : item.priority === "high" ? "bg-amber-100 text-amber-700" : "bg-blue-50 text-blue-700"}`}>
                {item.priority}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-5 text-slate-700">{item.content}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500"><span className="rounded-full bg-slate-100 px-2 py-1 capitalize">{item.status}</span>{item.delivered_count !== undefined ? <span>{item.delivered_count} delivered</span> : null}{item.read_count !== undefined ? <span>{item.read_count} read</span> : null}{item.read_rate !== undefined ? <span>{item.read_rate}% rate</span> : null}{item.scheduled_date ? <span>Scheduled {new Date(item.scheduled_date).toLocaleDateString()}</span> : null}</div>
            {canCreate ? <div className="mt-3 flex flex-wrap gap-2"><button type="button" title="Edit" aria-label="Edit" onClick={() => { setEditingId(item.id); setTitle(item.title); setContent(item.content); setPriority((item.priority as typeof priority) || "normal"); setStatus((item.status as typeof status) || "draft"); setOpen(true); }} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700"><Pencil className="size-4" /></button><button type="button" title={item.status === "active" ? "Unpublish" : "Publish"} aria-label={item.status === "active" ? "Unpublish" : "Publish"} onClick={() => void onAction(item.id, item.status === "active" ? "unpublish" : "publish")} className="grid size-8 place-items-center rounded-lg border border-blue-100 text-blue-700">{item.status === "active" ? <XCircle className="size-4" /> : <CheckCircle2 className="size-4" />}</button>{item.status === "active" && !item.emailSent ? <button type="button" title="Send email" aria-label="Send email" onClick={() => void onAction(item.id, "email")} className="grid size-8 place-items-center rounded-lg border border-emerald-100 text-emerald-700"><Mail className="size-4" /></button> : null}<button type="button" title="Delete" aria-label="Delete" onClick={() => void onAction(item.id, "delete")} className="grid size-8 place-items-center rounded-lg border border-rose-100 text-rose-700"><Trash2 className="size-4" /></button></div> : null}
          </article>
        ))}
        {!query && !items.length ? (
          <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
            No announcements right now.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function MobileMusicView({
  request,
  canManageSongs,
  canManagePlaylists,
  canDeletePlaylists,
  musicEndpoint,
  songs, query, onSearch, state, onMore,
  busy,
  onCreateSong,
}: {
  request: React.ComponentProps<typeof MobilePlaylists>["request"];
  canManageSongs: boolean;
  canManagePlaylists: boolean;
  canDeletePlaylists: boolean;
  musicEndpoint: string;
  songs: SongItem[];
  query: string;
  onSearch: (value: string) => void;
  state: "loading" | "ready" | "failed";
  onMore?: () => void;
  busy: boolean;
  onCreateSong: (data: { title: string; artist?: string; tempo?: number | null }) => Promise<SongItem | null>;
}) {
  const [title, setTitle] = useState("");
  const [section, setSection] = useState<"Playlists" | "Songs">("Playlists");
  const [artist, setArtist] = useState("");
  const [tempo, setTempo] = useState("");
  const [open, setOpen] = useState(false);
  const [selectedSong, setSelectedSong] = useState<SongItem | null>(null);
  const selectedSongRequestId = useRef(0);
  const [songPage, setSongPage] = useState(1);
  const [songPageSize, setSongPageSize] = useState(5);
  const songPageCount = Math.max(1, Math.ceil(songs.length / songPageSize));
  const currentSongPage = Math.min(songPage, songPageCount);
  const visibleSongs = songs.slice((currentSongPage - 1) * songPageSize, currentSongPage * songPageSize);

  function changeSongSearch(value: string) {
    setSongPage(1);
    onSearch(value);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedTempo = tempo.trim() ? Number(tempo) : null;
    const ok = await onCreateSong({
      title: title.trim(),
      artist: artist.trim() || undefined,
      tempo: parsedTempo && Number.isFinite(parsedTempo) ? parsedTempo : null,
    });
    if (ok) {
      setTitle("");
      setArtist("");
      setTempo("");
      setOpen(false);
    }
  }

  async function openSong(song: SongItem) {
    const requestId = ++selectedSongRequestId.current;
    setSelectedSong(song);
    try {
      const separator = musicEndpoint.includes("?") ? "&" : "?";
      const data = await request(`${musicEndpoint}${separator}id=${song.id}`, {}) as { item?: SongItem };
      if (requestId === selectedSongRequestId.current && data.item) setSelectedSong(data.item);
    } catch {
      // The already loaded song remains visible if the detail request fails.
    }
  }

  function closeLyrics() {
    selectedSongRequestId.current += 1;
    setSelectedSong(null);
  }

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Music library" className="flex rounded-2xl border border-slate-200 bg-white px-2 shadow-sm">
        {(["Playlists", "Songs"] as const).map((name) => (
          <button key={name} type="button" aria-pressed={section === name} onClick={() => setSection(name)}
            className={`flex min-h-12 flex-1 items-center justify-center gap-2 border-b-2 text-sm font-semibold ${section === name ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500"}`}>
            {name === "Playlists" ? <ListMusic className="size-4" /> : <Music className="size-4" />}
            {name}
          </button>
        ))}
      </div>
      <div hidden={section !== "Playlists"}>
        <MobilePlaylists
          request={request}
          onSongsCreated={() => onSearch(query)}
          canManagePlaylists={canManagePlaylists}
          canDeletePlaylists={canDeletePlaylists}
          onSongSelect={(song) => void openSong({
            id: song.id,
            title: song.title,
            artist: song.artist,
            tempo: null,
            youtube_url: song.youtubeLink ?? null,
            lyrics: song.lyrics,
          })}
        />
      </div>
      {section === "Songs" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
            <MobileSearch label="Search titles or lyrics" value={query} onChange={changeSongSearch} />
            {canManageSongs ? (
              <button
                type="button"
                aria-expanded={open}
                aria-label={open ? "Close song form" : "Add song"}
                onClick={() => setOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-blue-600 px-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:bg-blue-800 sm:px-4"
              >
                {open ? <><X aria-hidden className="size-4" />Close</> : <><Plus aria-hidden className="size-4" />Add song</>}
              </button>
            ) : null}
          </div>
          {canManageSongs && open ? (
            <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-blue-100 bg-slate-50 p-4">
              <label className="grid gap-1 text-xs font-semibold">
                Song title
                <input required value={title} onChange={(event) => setTitle(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-xs font-semibold">
                  Artist
                  <input value={artist} onChange={(event) => setArtist(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm" />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Tempo (BPM)
                  <input type="number" min={1} max={400} value={tempo} onChange={(event) => setTempo(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm" />
                </label>
              </div>
              <button disabled={busy} className="rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                {busy ? "Saving…" : "Save song"}
              </button>
            </form>
          ) : null}
          {visibleSongs.length ? (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {visibleSongs.map((song) => (
                <MobileMusicRow key={song.id} id={song.id} title={song.title} icon={Music} onOpen={() => void openSong(song)}>
                  {song.tempo || song.archived ? (
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      {song.tempo ? <span className="rounded-md bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">{song.tempo} BPM</span> : null}
                      {song.archived ? <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800">Archived</span> : null}
                    </span>
                  ) : null}
                </MobileMusicRow>
              ))}
            </ul>
          ) : null}
          {state === "loading" ? <p role="status" className="text-center text-sm text-slate-600">Loading songs…</p> : onMore ? (
            <button className="w-full rounded-xl border border-blue-200 bg-white text-sm font-semibold text-blue-700" onClick={onMore}>
              {state === "failed" ? "Couldn’t load songs. Retry" : "Show more songs"}
            </button>
          ) : null}
          {!songs.length && state === "ready" ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-center">
              <Music aria-hidden className="mx-auto mb-3 size-7 text-blue-600" />
              <p role="status" className="text-sm font-semibold text-blue-950">{query ? "No matching songs" : "No songs yet"}</p>
              {query ? <button type="button" className="text-sm font-semibold text-blue-600 hover:underline" onClick={() => changeSongSearch("")}>Clear search</button> : null}
            </div>
          ) : null}
          {songs.length ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>{(currentSongPage - 1) * songPageSize + 1}–{Math.min(currentSongPage * songPageSize, songs.length)} of {songs.length}</span>
              <label className="flex items-center gap-2">
                Per page
                <select value={songPageSize} onChange={(event) => { setSongPageSize(Number(event.target.value)); setSongPage(1); }} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5">
                  {[5, 10, 20].map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              {songPageCount > 1 ? (
                <div className="flex items-center gap-2">
                  <button type="button" aria-label="Previous page" disabled={currentSongPage === 1} onClick={() => setSongPage(currentSongPage - 1)} className="grid size-11 place-items-center rounded-xl border border-slate-200 bg-white text-blue-700 enabled:hover:bg-blue-50 disabled:opacity-40"><ChevronLeft className="size-4" /></button>
                  Page {currentSongPage} of {songPageCount}
                  <button type="button" aria-label="Next page" disabled={currentSongPage === songPageCount} onClick={() => setSongPage(currentSongPage + 1)} className="grid size-11 place-items-center rounded-xl border border-slate-200 bg-white text-blue-700 enabled:hover:bg-blue-50 disabled:opacity-40"><ChevronRight className="size-4" /></button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {selectedSong ? (
        <LyricsReader song={selectedSong} onClose={closeLyrics} />
      ) : null}
    </div>
  );
}

function LyricsReader({ song, onClose }: { song: SongItem; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState(18);
  const lyrics = song.lyrics?.trim();

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} role="dialog" aria-label={song.title + " lyrics"} onCancel={onClose}
      className="fixed inset-0 m-auto mb-0 max-h-[92dvh] w-full max-w-xl rounded-t-3xl bg-white text-slate-800 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm sm:mb-auto sm:rounded-3xl">
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex shrink-0 items-start gap-3 border-b border-blue-100 bg-linear-to-br from-blue-50 to-indigo-50/50 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-blue-700">
              <Music aria-hidden className="size-4" /> Lyrics
            </div>
            <h2 className="max-h-[16dvh] overflow-y-auto text-xl font-bold leading-tight text-blue-950 [overflow-wrap:anywhere]">{song.title}</h2>
          </div>
          <button type="button" aria-label="Close lyrics" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-slate-600 shadow-sm hover:text-blue-700">
            <X className="size-5" />
          </button>
        </header>
        <div tabIndex={0} className="min-h-0 space-y-6 overflow-y-auto overscroll-contain px-5 py-6 leading-[1.75] [overflow-wrap:anywhere] sm:px-8" style={{ fontSize: size }}>
          {lyrics ? lyrics.split(/\r?\n(?:[ \t]*\r?\n)+/).map((verse, index) => (
            <p key={index} className="whitespace-pre-wrap">{verse}</p>
          )) : (
            <p className="py-8 text-center text-sm text-slate-500">No lyrics available.</p>
          )}
        </div>
        {lyrics || song.youtube_url ? (
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {lyrics ? (
              <div role="group" aria-label="Lyrics text size" className="flex items-center divide-x divide-slate-100 rounded-xl border border-slate-200 bg-white font-semibold text-blue-700">
                <button type="button" aria-label="Decrease text size" disabled={size <= 14} onClick={() => setSize(size - 2)} className="size-11 text-sm disabled:opacity-40">A−</button>
                <button type="button" aria-label="Increase text size" disabled={size >= 30} onClick={() => setSize(size + 2)} className="size-11 text-lg disabled:opacity-40">A+</button>
              </div>
            ) : null}
            {song.youtube_url ? (
              <a href={song.youtube_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-700 hover:underline">
                Listen on YouTube <ExternalLink aria-hidden className="size-4" />
              </a>
            ) : null}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}

export function MobileFinanceView({
  showAdminFinance,
  showContributions,
  request,
  adminFinance,
}: {
  showAdminFinance: boolean;
  showContributions: boolean;
  request: React.ComponentProps<typeof MobileContributions>["request"];
  adminFinance: AdminFinanceData | null;
}) {
  const [personal, setPersonal] = useState(!showAdminFinance);
  return (
    <div className="space-y-5">
      {showAdminFinance && showContributions ? (
        <div className="flex gap-1 rounded-xl bg-slate-200 p-1 text-xs font-bold">
          {["Finance", "My Contributions"].map((label, index) => (
            <button key={label} aria-pressed={personal === Boolean(index)} onClick={() => setPersonal(Boolean(index))}
              className="flex-1 rounded-lg text-slate-600 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm">
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {showAdminFinance && !personal ? <AdminFinanceView adminFinance={adminFinance} /> : null}
      {showContributions && personal ? <MobileContributions request={request} /> : null}
    </div>
  );
}

function AdminFinanceView({ adminFinance }: { adminFinance: AdminFinanceData | null }) {
  const tabs = ["overview", "contributions", "payments", "events", "expenses"] as const;
  const [section, setSection] = useState<(typeof tabs)[number]>("overview");
  const money = (value: number) => value.toLocaleString() + " RWF";
  const labels: Record<typeof tabs[number], string> = { overview: "Overview", contributions: "Contrib.", payments: "Payments", events: "Events", expenses: "Expenses" };
  const payments = adminFinance?.payments ?? [];
  const expenses = adminFinance?.expenses ?? [];
  return <div className="space-y-4">
    <a href="/admin/finance" className="flex items-center justify-between rounded-2xl border border-blue-100 bg-blue-50 px-3.5 py-3 text-xs font-bold text-blue-800"><span>Open full finance management</span><ExternalLink className="size-4" /></a>
    <div role="tablist" aria-label="Finance sections" className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-sm">{tabs.map((tab) => <button key={tab} type="button" role="tab" aria-selected={section === tab} onClick={() => setSection(tab)} className={`min-h-10 shrink-0 rounded-xl px-3 text-[11px] font-bold ${section === tab ? "bg-blue-700 text-white" : "text-slate-600"}`}>{labels[tab]}</button>)}</div>
    {section === "overview" ? <>
      {adminFinance ? <div className="grid grid-cols-2 gap-2.5"><FinanceMetric label="Payments received" value={money(payments.reduce((sum, item) => sum + item.amount, 0))} tone="emerald" /><FinanceMetric label="Expenses" value={money(expenses.reduce((sum, item) => sum + item.amount, 0))} tone="rose" /><FinanceMetric label="Active events" value={String(adminFinance.events.length)} tone="blue" /><FinanceMetric label="Contributions" value={String(adminFinance.contributions.length)} tone="amber" /></div> : null}
      {adminFinance ? <FinanceList title="Recent Payments">{payments.slice(0, 8).map((item) => <FinanceRow key={item.id} title={item.member} meta={`${item.date} · ${item.method}`} amount={money(item.amount)} />)}</FinanceList> : null}
    </> : null}
    {section === "contributions" && adminFinance ? <FinanceList title="Member Contributions">{adminFinance.contributions.map((item) => <FinanceRow key={item.id} title={item.member} meta={`${item.year} · ${item.status}`} amount={money(item.annual_amount)} />)}</FinanceList> : null}
    {section === "payments" && adminFinance ? <FinanceList title="All Completed Payments">{payments.map((item) => <FinanceRow key={item.id} title={item.member} meta={`${item.date} · ${item.method}`} amount={money(item.amount)} />)}</FinanceList> : null}
    {section === "events" && adminFinance ? <FinanceList title="Active Contribution Events">{adminFinance.events.map((item) => <article key={item.id} className="rounded-xl border border-slate-100 p-3"><b className="text-sm">{item.title}</b>{item.description ? <p className="mt-1 text-xs text-slate-600">{item.description}</p> : null}<p className="mt-2 text-xs font-semibold text-blue-700">Goal: {money(item.goal_amount)} · Suggested: {money(item.suggested_amount)}</p></article>)}</FinanceList> : null}
    {section === "expenses" && adminFinance ? <FinanceList title="Expenses">{expenses.map((item) => <FinanceRow key={item.id} title={item.category || "Expense"} meta={`${item.date || "No date"} · ${item.status}`} amount={money(item.amount)} tone="rose" />)}</FinanceList> : null}
  </div>;
}

function FinanceMetric({ label, value, tone }: { label: string; value: string; tone: "blue" | "emerald" | "rose" | "amber" }) { const colors = { blue: "bg-blue-50 text-blue-700", emerald: "bg-emerald-50 text-emerald-700", rose: "bg-rose-50 text-rose-700", amber: "bg-amber-50 text-amber-700" }; return <div className={`rounded-2xl p-3 ${colors[tone]}`}><p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{label}</p><p className="mt-1 text-sm font-extrabold tabular-nums">{value}</p></div>; }
function FinanceList({ title, children }: { title: string; children: React.ReactNode }) { return <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h2 className="text-sm font-bold text-slate-900">{title}</h2><div className="mt-2.5 grid gap-2">{children}</div></section>; }
function FinanceRow({ title, meta, amount, tone = "emerald" }: { title: string; meta: string; amount: string; tone?: "emerald" | "rose" }) { return <article className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3"><div><b className="block text-xs text-slate-900">{title}</b><span className="text-[11px] text-slate-500">{meta}</span></div><b className={`text-sm tabular-nums ${tone === "rose" ? "text-rose-700" : "text-emerald-700"}`}>{amount}</b></article>; }
