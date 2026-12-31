"use client";

import { MobileContributions } from "./mobile-contributions";
import { MobileMusicRow } from "./mobile-music-row";
import { MobilePlaylists } from "./mobile-playlists";
import { MobileSearch } from "./mobile-search";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FileText,
  Gavel,
  HandCoins,
  Link2,
  ListMusic,
  LoaderCircle,
  Mail,
  Music,
  Pencil,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
  Users,
  UserRound,
  ContactRound,
  UserRoundPlus,
} from "lucide-react";
import type { mobileVisibleFeatures } from "@/lib/mobile-access";

export type AdminDashboardSummary = {
  admin: boolean;
  tabs: Array<{
    key: string;
    title: string;
    page: string;
    description: string;
  }>;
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
  families?: string[];
  payments: Array<{
    id: number;
    member: string;
    amount: number;
    date: string;
    method: string;
    year: number;
    term?: number | null;
    notes?: string | null;
    recorded_by?: string | null;
  }>;
  events: Array<{
    id: number;
    title: string;
    description: string | null;
    goal_amount: number;
    suggested_amount: number;
    start_date: string;
    end_date: string | null;
  }>;
  contributions: Array<{
    id: number;
    user_id?: number;
    member: string;
    family?: string;
    annual_amount: number;
    paid_amount?: number;
    term_amounts?: Record<number, number>;
    status: string;
    year: number;
  }>;
  expenses: Array<{
    id: number;
    category: string | null;
    description: string | null;
    amount: number;
    date: string | null;
    status: string;
    year: number;
    approver?: string | null;
  }>;
};

export function MobileUsersView({ token }: { token: string | null }) {
  const [users, setUsers] = useState<
    Array<{
      id: number;
      name: string;
      email: string;
      status: string;
      roles: string[];
    }>
  >([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [roles, setRoles] = useState<
    Array<{ id: number; displayName: string }>
  >([]);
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
        if (!response.ok)
          throw new Error(
            result?.message || `Unable to load users (${response.status}).`,
          );
        return result;
      })
      .then((result) => {
        if (active) {
          setUsers(result?.users ?? []);
          setStats(result?.stats ?? {});
          setRoles(result?.roles ?? []);
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : "Unable to load users.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);
  const visible = users.filter(
    (user) =>
      (!roleFilter || user.roles.includes(roleFilter)) &&
      `${user.name} ${user.email} ${user.roles.join(" ")}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const statCards = [
    ["total", "Total users"],
    ["active", "Active"],
    ["inactive", "Inactive"],
    ["male", "Male"],
    ["female", "Female"],
    ["permanent", "Permanent"],
  ] as const;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            User Management
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Review member accounts and assigned roles.
          </p>
        </div>
        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700">
          {users.length} users
        </span>
      </div>
      <MobileSearch label="Search users" value={query} onChange={setQuery} />
      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : loading ? (
        <p className="text-center text-sm text-slate-500">Loading users…</p>
      ) : (
        <div className="grid gap-2">
          {visible.map((user) => (
            <article
              key={user.id}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <b className="block truncate text-sm text-slate-900">
                    {user.name}
                  </b>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {user.email}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-1 text-[10px] font-bold capitalize ${user.status === "active" ? "bg-emerald-100 text-emerald-700" : user.status === "pending" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}
                >
                  {user.status}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {user.roles.map((role) => (
                  <span
                    key={role}
                    className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700"
                  >
                    {role}
                  </span>
                ))}
              </div>
            </article>
          ))}
          {!visible.length ? (
            <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
              No users found.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}

type Features = ReturnType<typeof mobileVisibleFeatures>;

export function MobileWorkspaceView({
  features,
  summary,
  onOpenTab,
}: {
  features: Features;
  summary: AdminDashboardSummary | null;
  onOpenTab: (
    tab:
      | "discipline"
      | "permission"
      | "announcements"
      | "music"
      | "finance"
      | "forms",
  ) => void;
}) {
  const webModules = [
    {
      show: features.contributions,
      label: "My contributions",
      href: "/admin/contributions",
      copy: "Full contribution history and giving tools.",
    },
    {
      show: features.forms,
      label: "Forms and results",
      href: "/admin/forms",
      copy: "Access your forms in the web portal.",
    },
    {
      show: true,
      label: "Community",
      href: "/admin/community",
      copy: "Open the full conversation and chat tools.",
    },
    {
      show: features.family,
      label: "My family",
      href: "/admin/family",
      copy: "Family members and shared activities.",
    },
    {
      show: features.disciplineDpt,
      label: "Discipline tools",
      href: "/admin/discipline",
      copy: "Full attendance and discipline administration.",
    },
    {
      show: features.musicDpt || features.playlists,
      label: "Music library",
      href: features.musicDpt ? "/admin/music" : "/admin/music?tab=playlist",
      copy: "Playlists, songs and worship teams.",
    },
    {
      show: features.financeDpt,
      label: "Finance tools",
      href: "/admin/finance",
      copy: "Manage payments and financial reports.",
    },
    {
      show: features.announcementsManage,
      label: "Manage announcements",
      href: "/admin/announcements",
      copy: "Manage published announcements.",
    },
    {
      show: features.usersDpt,
      label: "User Management",
      href: "/admin/users",
      copy: "Approve, edit roles, and manage member accounts.",
    },
    {
      show: features.probationDpt,
      label: "Probation Monitoring",
      href: "/admin/probation",
      copy: "Track probation milestones and approvals.",
    },
    {
      show: features.socialDpt,
      label: "Social Fellowship DPT",
      href: "/admin/social-fellowship",
      copy: "Families, members, and fellowship tasks.",
    },
    {
      show: features.intercessionDpt,
      label: "Intercession DPT",
      href: "/admin/intercession",
      copy: "Build forms, review submissions, and reports.",
    },
    {
      show: features.actionPlans,
      label: "Action Plans",
      href: "/admin/action-plans",
      copy: "Department action plans and task progress.",
    },
    {
      show: features.permissionsManager,
      label: "Permission Manager",
      href: "/admin/permissions",
      copy: "Configure roles and page/feature permissions.",
    },
    {
      show: features.settings,
      label: "System Settings",
      href: "/admin/settings",
      copy: "Notifications, periods, and app settings.",
    },
    {
      show: features.parent,
      label: "Parent Dashboard",
      href: "/admin/parent",
      copy: "View linked family member activity.",
    },
  ].filter((item) => item.show);

  const mobileActions = [
    {
      show: features.disciplineDpt,
      tab: "discipline" as const,
      title: "Discipline",
      copy: "Attendance sessions and discipline records.",
      icon: <Gavel className="size-5" />,
    },
    {
      show: features.disciplineDpt,
      tab: "permission" as const,
      title: "Permission Requests",
      copy: "Review, approve, reject, or create requests.",
      icon: <ClipboardList className="size-5" />,
    },
    {
      show: features.announcementsManage || features.announcements,
      tab: "announcements" as const,
      title: "Announcements",
      copy: features.announcementsManage
        ? "View and publish announcements."
        : "Read team announcements.",
      icon: <Bell className="size-5" />,
    },
    {
      show: features.musicDpt || features.playlists,
      tab: "music" as const,
      title: "Music",
      copy: features.manageSongs
        ? "Browse songs and add new ones."
        : "View worship songs and playlists.",
      icon: <Music className="size-5" />,
    },
    {
      show: features.financeDpt || features.contributions,
      tab: "finance" as const,
      title: features.financeDpt ? "Finance Overview" : "My Contributions",
      copy: features.financeDpt
        ? "Recent payments and active events."
        : "Track your annual commitments and payments.",
      icon: <HandCoins className="size-5" />,
    },
    {
      show: features.intercessionDpt || features.forms,
      tab: "forms" as const,
      title: features.intercessionDpt
        ? "Intercession & Spiritual Action Plans"
        : "Forms",
      copy: features.intercessionDpt
        ? "Build forms, review submissions, and manage spiritual action plans."
        : "View active forms and submission status.",
      icon: <FileText className="size-5" />,
    },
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
                if (card.key === "users")
                  window.location.assign("/admin/users");
                else if (card.key === "discipline") onOpenTab("permission");
                else if (card.key === "announcements")
                  onOpenTab("announcements");
                else if (card.key === "music") onOpenTab("music");
                else if (card.key === "finance") onOpenTab("finance");
                else if (card.key === "intercession") {
                  if (features.forms) onOpenTab("forms");
                  else window.location.assign("/admin/intercession");
                }
              }}
              className="rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:border-blue-300"
            >
              <p className="text-2xl font-extrabold text-blue-700">
                {card.value}
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-600">
                {card.label}
              </p>
            </button>
          ))}
        </section>
      ) : null}

      <section>
        <h2 className="text-sm font-bold text-slate-900">
          Mobile tools for your role
        </h2>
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
                <span className="block text-xs text-slate-500">
                  {item.copy}
                </span>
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
                  <b className="block text-xs font-bold text-slate-900">
                    {mod.label}
                  </b>
                  <span className="block text-[11px] text-slate-500">
                    {mod.copy}
                  </span>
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

export function MobileSocialView({
  data,
}: {
  data: {
    year: number;
    plans?: Array<{
      id: number;
      title: string;
      description: string | null;
      status: string;
      progress: number;
      dueDate: string;
      tasks: number;
    }>;
    families: Array<{
      id: number;
      name: string;
      parent: string | null;
      description: string | null;
      motto: string | null;
      createdAt: string;
      membersCount: number;
      members?: Array<{
        id: number;
        name: string;
        phone: string | null;
        role: string;
      }>;
    }>;
  } | null;
}) {
  const [search, setSearch] = useState("");
  const [year, setYear] = useState(
    String(data?.year ?? new Date().getFullYear()),
  );
  const allFamilies = data?.families ?? [];
  const plans = data?.plans ?? [];
  const families = allFamilies.filter((family) =>
    family.name.toLowerCase().includes(search.toLowerCase()),
  );
  const [selectedFamily, setSelectedFamily] = useState<
    (typeof families)[number] | null
  >(null);
  const [parentFamily, setParentFamily] = useState<
    (typeof families)[number] | null
  >(null);
  const [parentCandidate, setParentCandidate] = useState<number | null>(null);
  const [parentSearch, setParentSearch] = useState("");
  const [socialTab, setSocialTab] = useState<
    "families" | "users" | "tasks" | "plans"
  >("families");
  return (
    <section className="space-y-3 p-3">
      <div className="grid grid-cols-4 gap-1 rounded-xl bg-white p-2 shadow-sm">
        <button
          onClick={() => setSocialTab("families")}
          className={`rounded-lg px-1 py-2 text-[10px] font-semibold ${socialTab === "families" ? "bg-blue-600 text-white" : "bg-slate-50"}`}
        >
          <Users className="mx-auto size-4" />
          Families
        </button>
        <button
          onClick={() => setSocialTab("users")}
          className={`rounded-lg px-1 py-2 text-[10px] ${socialTab === "users" ? "bg-blue-600 text-white" : "bg-slate-50"}`}
        >
          <UserRound className="mx-auto size-4" />
          Users
        </button>
        <button
          onClick={() => setSocialTab("tasks")}
          className={`rounded-lg px-1 py-2 text-[10px] ${socialTab === "tasks" ? "bg-blue-600 text-white" : "bg-slate-50"}`}
        >
          <ClipboardList className="mx-auto size-4" />
          Tasks
        </button>
        <button
          onClick={() => setSocialTab("plans")}
          className={`rounded-lg px-1 py-2 text-[10px] ${socialTab === "plans" ? "bg-blue-600 text-white" : "bg-slate-50"}`}
        >
          <FileText className="mx-auto size-4" />
          Plans
        </button>
      </div>
      <div
        className={`${socialTab === "families" ? "" : "hidden"} rounded-xl bg-white p-3 shadow-sm`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Families</h2>
          <span className="text-[10px] text-slate-400">
            Showing families for year: {year}
          </span>
        </div>
        <div className="mt-3 flex gap-2">
          <select
            value={year}
            onChange={(event) => setYear(event.target.value)}
            className="flex-1 rounded-lg border p-2 text-sm"
          >
            <option>{year}</option>
          </select>
          <button className="rounded-lg bg-blue-700 px-3 text-xs font-bold text-white">
            ＋ Add Family
          </button>
        </div>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="⌕  Search families..."
          className="mt-3 w-full rounded-lg border p-2.5 text-sm"
        />
        <div className="mt-3 space-y-2">
          {families.map((family) => (
            <article
              key={family.id}
              className="rounded-xl border border-slate-200 p-3"
            >
              <div className="flex justify-between">
                <h3 className="text-sm font-bold">{family.name}</h3>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px]">
                  {family.membersCount} members
                </span>
              </div>
              <p className="mt-2 text-[10px] text-slate-500">
                ♧ Parent: {family.parent ?? "Not assigned"}
              </p>
              <p className="mt-2 text-[11px] text-slate-600">
                {family.description ?? family.motto ?? "--"}
              </p>
              <div className="my-3 border-t" />
              <p className="text-[10px] text-slate-400">
                ▣ {new Date(family.createdAt).toLocaleDateString()}
              </p>
              <div className="mt-2 grid grid-cols-[1fr_auto_auto] gap-1">
                <button
                  onClick={() => setSelectedFamily(family)}
                  className="rounded-lg bg-blue-50 py-2 text-[10px] text-blue-700"
                >
                  <ContactRound className="mr-1 inline size-3.5" /> Members
                </button>
                <button className="rounded-lg bg-red-50 px-3 text-red-500">
                  <Trash2 className="mx-auto size-3.5" />
                </button>
                <button
                  onClick={() => {
                    setParentFamily(family);
                    setParentCandidate(null);
                    setParentSearch("");
                  }}
                  className="rounded-lg bg-amber-50 px-3 text-amber-700"
                >
                  <UserRoundPlus className="mr-1 inline size-3.5" /> Parent
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
      {socialTab === "users" ? (
        <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Users</h2>
              <p className="text-[10px] text-slate-400">
                Showing users for year: {year}
              </p>
            </div>
            <span className="text-xs text-slate-400">
              {allFamilies.reduce(
                (sum, family) => sum + (family.members?.length ?? 0),
                0,
              )}
            </span>
          </div>
          <select className="mt-3 rounded-lg border border-slate-200 p-2 text-xs">
            <option>{year}</option>
          </select>
          <button className="mt-3 w-full rounded-lg bg-blue-700 py-2 text-xs font-bold text-white">
            ♙ Add User to Family
          </button>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="⌕ Search by name or family..."
            className="mt-3 w-full rounded-lg border border-slate-200 p-2.5 text-xs"
          />
          <div className="mt-3 space-y-2">
            {allFamilies
              .flatMap((family) =>
                (family.members ?? []).map((member) => ({
                  ...member,
                  familyName: family.name,
                })),
              )
              .filter(
                (member) =>
                  member.name.toLowerCase().includes(search.toLowerCase()) ||
                  member.familyName
                    .toLowerCase()
                    .includes(search.toLowerCase()),
              )
              .map((member) => (
                <article
                  key={`${member.familyName}-${member.id}`}
                  className="rounded-xl border border-slate-100 p-2.5 shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-600 px-2 py-1.5 text-[10px] font-bold text-white">
                      {member.name
                        .split(" ")
                        .map((part) => part[0])
                        .join("")
                        .slice(0, 2)}
                    </span>
                    <b className="text-xs">{member.name}</b>
                  </div>
                  <div className="mt-2 flex gap-1 text-[10px]">
                    <span className="rounded-full bg-emerald-50 px-2 py-1 text-emerald-700">
                      Active
                    </span>
                    <span className="rounded-full bg-blue-50 px-2 py-1 text-blue-700">
                      {member.familyName}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-1">
                      {member.role}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500">
                    {member.phone ?? "No phone number"}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button className="rounded-lg border border-slate-200 py-1.5 text-[11px]">
                      Details
                    </button>
                    <button className="rounded-lg bg-red-50 py-1.5 text-[11px] text-red-600">
                      Remove
                    </button>
                  </div>
                </article>
              ))}
          </div>
        </div>
      ) : null}
      {socialTab === "tasks" ? (
        <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
          <h2 className="text-base font-bold">Family Tasks</h2>
          <button className="mt-3 w-full rounded-lg bg-blue-600 py-2 text-xs font-bold text-white">
            ＋ New Task
          </button>
          <div className="mt-4 space-y-3">
            <label className="block text-[10px] text-slate-600">
              Due Date
              <select className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-xs">
                <option>All Tasks</option>
                <option>Due today</option>
                <option>Overdue</option>
              </select>
            </label>
            <label className="block text-[10px] text-slate-600">
              Status
              <select className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-xs">
                <option>All Status</option>
                <option>Pending</option>
                <option>Completed</option>
              </select>
            </label>
            <label className="block text-[10px] text-slate-600">
              Family
              <select className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-xs">
                <option>All Families</option>
                {allFamilies.map((family) => (
                  <option key={family.id}>{family.name}</option>
                ))}
              </select>
            </label>
            <button className="w-full rounded-lg bg-slate-100 py-2 text-xs text-slate-600">
              ▽ Reset
            </button>
          </div>
          <div className="mt-5 rounded-xl border border-slate-100 p-8 text-center">
            <ClipboardList className="mx-auto size-10 text-slate-300" />
            <p className="mt-2 text-xs text-slate-400">No tasks yet</p>
            <button className="mt-3 text-xs text-blue-600">
              Create your first task
            </button>
          </div>
        </div>
      ) : null}
      {socialTab === "plans" ? (
        <div className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm">
          <h2 className="text-base font-bold">
            Social Fellowship Action Plans
          </h2>
          <button className="mt-3 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white">
            ＋ Create New Action Plan
          </button>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-red-50 p-3 text-center">
              <b className="text-red-600">
                {plans.filter((plan) => plan.status === "overdue").length}
              </b>
              <p className="text-[10px] text-red-600">Overdue</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-3 text-center">
              <b className="text-amber-600">0</b>
              <p className="text-[10px] text-amber-600">Due Soon</p>
            </div>
            <div className="rounded-lg bg-blue-50 p-3 text-center">
              <b className="text-blue-600">{plans.length}</b>
              <p className="text-[10px] text-blue-600">To Do</p>
            </div>
          </div>
          <input
            placeholder="⌕ Search action plans..."
            className="mt-4 w-full rounded-lg border border-slate-200 p-2.5 text-xs"
          />
          <select className="mt-2 w-full rounded-lg border border-slate-200 p-2.5 text-xs">
            <option>All Statuses</option>
          </select>
          <div className="mt-4 space-y-2">
            {plans.map((plan) => (
              <article
                key={plan.id}
                className="rounded-xl border border-slate-200 p-3"
              >
                <h3 className="text-sm font-bold">{plan.title}</h3>
                <span className="mt-2 inline-block rounded-full bg-blue-50 px-2 py-1 text-[10px] text-blue-700">
                  {plan.status}
                </span>
                <p className="mt-2 text-xs text-slate-600">
                  {plan.description ?? "Social fellowship action plan"}
                </p>
                <p className="mt-2 text-[10px] text-slate-500">
                  Tasks: {plan.tasks}　Due:{" "}
                  {new Date(plan.dueDate).toLocaleDateString()}
                </p>
                <div className="mt-2 h-1 rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-blue-600"
                    style={{ width: `${plan.progress}%` }}
                  />
                </div>
                <p className="mt-1 text-right text-[10px]">{plan.progress}%</p>
                <button className="mt-2 rounded-lg border px-3 py-1.5 text-xs">
                  Action　⌄
                </button>
              </article>
            ))}
          </div>
        </div>
      ) : null}
      {selectedFamily ? (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:justify-center">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between border-b px-3 py-3">
              <div>
                <h2 className="text-base font-bold">{selectedFamily.name}</h2>
                <p className="text-xs text-slate-500">
                  {selectedFamily.membersCount} members
                </p>
              </div>
              <button
                onClick={() => setSelectedFamily(null)}
                className="text-xl text-slate-400"
              >
                ×
              </button>
            </div>
            {(selectedFamily.members ?? []).map((member) => (
              <div key={member.id} className="border-b px-3 py-3">
                <p className="text-sm font-medium">{member.name}</p>
                <p className="text-[11px] text-slate-400">
                  {member.phone ?? "No phone"}
                </p>
                <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-1 text-[10px]">
                  {member.role}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {parentFamily ? (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:justify-center">
          <div className="max-h-[95vh] w-full overflow-y-auto rounded-t-2xl bg-white p-3 sm:max-w-md sm:rounded-2xl">
            <div className="flex justify-between border-b pb-3">
              <h2 className="text-base font-bold">Change Family Parent</h2>
              <button
                onClick={() => setParentFamily(null)}
                className="text-xl text-slate-400"
              >
                ×
              </button>
            </div>
            <p className="mt-3 text-xs">
              <b>Family:</b> {parentFamily.name}
            </p>
            <div className="mt-2 rounded-lg bg-slate-100 p-3 text-xs">
              ▣ Year: {year}
            </div>
            <p className="mt-3 text-xs">Current Parent</p>
            <div className="rounded-lg bg-slate-100 p-3 text-xs">
              ♙ {parentFamily.parent ?? "No parent assigned"}
            </div>
            <label className="mt-3 block text-xs">
              Search Family Members
              <input
                value={parentSearch}
                onChange={(event) => setParentSearch(event.target.value)}
                placeholder="Search members by name..."
                className="mt-1 w-full rounded-lg border p-2.5 text-sm"
              />
            </label>
            <p className="mt-3 text-xs">Select New Parent</p>
            <div className="mt-1 overflow-hidden rounded-lg border">
              {(parentFamily.members ?? [])
                .filter((member) =>
                  member.name
                    .toLowerCase()
                    .includes(parentSearch.toLowerCase()),
                )
                .map((member) => (
                  <button
                    key={member.id}
                    onClick={() => setParentCandidate(member.id)}
                    className={`flex w-full items-center gap-2 border-b p-3 text-left text-xs ${parentCandidate === member.id ? "bg-blue-50" : "bg-white"}`}
                  >
                    <UserRound className="size-6 rounded-full bg-slate-100 p-1 text-slate-500" />
                    {member.name}
                  </button>
                ))}
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              Click on a family member to assign them as the new parent.
            </p>
            <button
              disabled={!parentCandidate}
              onClick={() => setParentFamily(null)}
              className="mt-4 w-full rounded-lg bg-blue-700 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              Change Parent
            </button>
            <button
              onClick={() => setParentFamily(null)}
              className="mt-2 w-full rounded-lg border py-2.5 text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </section>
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
  onCreate: (data: {
    title: string;
    content: string;
    priority: "normal" | "high" | "urgent";
    status: "active" | "scheduled" | "draft";
    scheduledDate?: string;
    expiryDate?: string;
    targetType: "all" | "roles" | "users" | "filters";
    targetRoles: number[];
    targetUsers: number[];
    targetAudience?: string;
  }) => Promise<boolean>;
  onAction: (
    id: number,
    action: "publish" | "unpublish" | "email" | "delete",
  ) => Promise<boolean>;
  onUpdate: (
    id: number,
    data: {
      title: string;
      content: string;
      priority: "normal" | "high" | "urgent";
      status: "active" | "scheduled" | "draft";
      scheduledDate?: string;
      expiryDate?: string;
    },
  ) => Promise<boolean>;
  token: string | null;
}) {
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [content, setContent] = useState("");
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">(
    "normal",
  );
  const [status, setStatus] = useState<"active" | "scheduled" | "draft">(
    "active",
  );
  const [scheduledDate, setScheduledDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [targetType, setTargetType] = useState<
    "all" | "roles" | "users" | "filters"
  >("all");
  const [roles, setRoles] = useState<
    Array<{ id: number; displayName: string }>
  >([]);
  const [users, setUsers] = useState<
    Array<{ id: number; name: string; email: string; status?: string }>
  >([]);
  const [targetRoles, setTargetRoles] = useState<number[]>([]);
  const [targetUsers, setTargetUsers] = useState<number[]>([]);
  const [filterStatus, setFilterStatus] = useState("active");
  const [recipientSearch, setRecipientSearch] = useState("");
  useEffect(() => {
    if (!token || !canCreate) return;
    fetch("/api/mobile/admin/announcements", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then((response) => response.json())
      .then((data) => {
        setRoles(data.roles ?? []);
        setUsers(data.users ?? []);
      })
      .catch(() => undefined);
  }, [canCreate, token]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const visibleItems = items.filter(
    (item) =>
      [item.title, item.content].some((text) =>
        text.toLowerCase().includes(query.trim().toLowerCase()),
      ) &&
      (statusFilter === "all" || item.status === statusFilter),
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resolvedUsers =
      targetType === "filters"
        ? users
            .filter((user) => !user.status || user.status === filterStatus)
            .map((user) => user.id)
        : targetUsers;
    const payload = {
      title: title.trim(),
      content: content.trim(),
      priority,
      status,
      scheduledDate: scheduledDate || undefined,
      expiryDate: expiryDate || undefined,
    };
    const ok = editingId
      ? await onUpdate(editingId, payload)
      : await onCreate({
          ...payload,
          targetType,
          targetRoles,
          targetUsers: resolvedUsers,
          targetAudience:
            targetType === "filters"
              ? `Account status: ${filterStatus}`
              : undefined,
        });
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
            <form
              onSubmit={submit}
              className="mt-3 grid gap-3 rounded-2xl border border-blue-100 bg-slate-50 p-4"
            >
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
                <select
                  value={targetType}
                  onChange={(event) =>
                    setTargetType(event.target.value as typeof targetType)
                  }
                  className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                >
                  <option value="all">All Users</option>
                  <option value="roles">Select Roles</option>
                  <option value="users">Select Users</option>
                  <option value="filters">Filter Users</option>
                </select>
              </label>
              {targetType === "roles" ? (
                <div className="grid gap-2">
                  <span className="text-xs font-semibold">Select roles</span>
                  <input
                    value={recipientSearch}
                    onChange={(event) => setRecipientSearch(event.target.value)}
                    placeholder="Search roles..."
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  />
                  <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                    {roles
                      .filter((role) =>
                        role.displayName
                          .toLowerCase()
                          .includes(recipientSearch.toLowerCase()),
                      )
                      .map((role) => (
                        <label
                          key={role.id}
                          className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0"
                        >
                          <input
                            type="checkbox"
                            checked={targetRoles.includes(role.id)}
                            onChange={() =>
                              setTargetRoles((current) =>
                                current.includes(role.id)
                                  ? current.filter((id) => id !== role.id)
                                  : [...current, role.id],
                              )
                            }
                          />
                          {role.displayName}
                        </label>
                      ))}
                  </div>
                </div>
              ) : null}
              {targetType === "users" ? (
                <div className="grid gap-2">
                  <span className="text-xs font-semibold">Select users</span>
                  <input
                    value={recipientSearch}
                    onChange={(event) => setRecipientSearch(event.target.value)}
                    placeholder="Search users..."
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  />
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                    {users
                      .filter((user) =>
                        `${user.name} ${user.email}`
                          .toLowerCase()
                          .includes(recipientSearch.toLowerCase()),
                      )
                      .map((user) => (
                        <label
                          key={user.id}
                          className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0"
                        >
                          <input
                            type="checkbox"
                            checked={targetUsers.includes(user.id)}
                            onChange={() =>
                              setTargetUsers((current) =>
                                current.includes(user.id)
                                  ? current.filter((id) => id !== user.id)
                                  : [...current, user.id],
                              )
                            }
                          />
                          <span>
                            <b className="block">{user.name}</b>
                            <small className="text-slate-500">
                              {user.email}
                            </small>
                          </span>
                        </label>
                      ))}
                  </div>
                </div>
              ) : null}
              {targetType === "filters" ? (
                <label className="grid gap-1 text-xs font-semibold">
                  Filter by account status
                  <select
                    value={filterStatus}
                    onChange={(event) => setFilterStatus(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  >
                    <option value="active">Active users</option>
                    <option value="pending">Pending users</option>
                    <option value="inactive">Inactive users</option>
                  </select>
                </label>
              ) : null}
              <label className="grid gap-1 text-xs font-semibold">
                Priority
                <select
                  value={priority}
                  onChange={(event) =>
                    setPriority(
                      event.target.value as "normal" | "high" | "urgent",
                    )
                  }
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
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="grid gap-1 text-xs font-semibold">
                  Status
                  <select
                    value={status}
                    onChange={(event) =>
                      setStatus(event.target.value as typeof status)
                    }
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="draft">Draft</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Schedule date
                  <input
                    type="date"
                    value={scheduledDate}
                    onChange={(event) => setScheduledDate(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Expiry date
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(event) => setExpiryDate(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  />
                </label>
              </div>
              <button
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
                Publish
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-3">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <MobileSearch
            label="Search announcements"
            value={query}
            onChange={setQuery}
          />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600"
          >
            <option value="all">All status</option>
            <option value="active">Active</option>
            <option value="scheduled">Scheduled</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </div>
        {query && !visibleItems.length ? (
          <p role="status">No matching announcements.</p>
        ) : null}
        {visibleItems.map((item) => (
          <article
            key={item.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${item.priority === "urgent" ? "bg-rose-100 text-rose-700" : item.priority === "high" ? "bg-amber-100 text-amber-700" : "bg-blue-50 text-blue-700"}`}
              >
                {item.priority}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-5 text-slate-700">
              {item.content}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span className="rounded-full bg-slate-100 px-2 py-1 capitalize">
                {item.status}
              </span>
              {item.delivered_count !== undefined ? (
                <span>{item.delivered_count} delivered</span>
              ) : null}
              {item.read_count !== undefined ? (
                <span>{item.read_count} read</span>
              ) : null}
              {item.read_rate !== undefined ? (
                <span>{item.read_rate}% rate</span>
              ) : null}
              {item.scheduled_date ? (
                <span>
                  Scheduled {new Date(item.scheduled_date).toLocaleDateString()}
                </span>
              ) : null}
            </div>
            {canCreate ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  title="Edit"
                  aria-label="Edit"
                  onClick={() => {
                    setEditingId(item.id);
                    setTitle(item.title);
                    setContent(item.content);
                    setPriority((item.priority as typeof priority) || "normal");
                    setStatus((item.status as typeof status) || "draft");
                    setOpen(true);
                  }}
                  className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700"
                >
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  title={item.status === "active" ? "Unpublish" : "Publish"}
                  aria-label={
                    item.status === "active" ? "Unpublish" : "Publish"
                  }
                  onClick={() =>
                    void onAction(
                      item.id,
                      item.status === "active" ? "unpublish" : "publish",
                    )
                  }
                  className="grid size-8 place-items-center rounded-lg border border-blue-100 text-blue-700"
                >
                  {item.status === "active" ? (
                    <XCircle className="size-4" />
                  ) : (
                    <CheckCircle2 className="size-4" />
                  )}
                </button>
                {item.status === "active" && !item.emailSent ? (
                  <button
                    type="button"
                    title="Send email"
                    aria-label="Send email"
                    onClick={() => void onAction(item.id, "email")}
                    className="grid size-8 place-items-center rounded-lg border border-emerald-100 text-emerald-700"
                  >
                    <Mail className="size-4" />
                  </button>
                ) : null}
                <button
                  type="button"
                  title="Delete"
                  aria-label="Delete"
                  onClick={() => void onAction(item.id, "delete")}
                  className="grid size-8 place-items-center rounded-lg border border-rose-100 text-rose-700"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ) : null}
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
  songs,
  query,
  onSearch,
  state,
  onMore,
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
  onCreateSong: (data: {
    title: string;
    artist?: string;
    tempo?: number | null;
  }) => Promise<SongItem | null>;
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
  const visibleSongs = songs.slice(
    (currentSongPage - 1) * songPageSize,
    currentSongPage * songPageSize,
  );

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
      const data = (await request(
        `${musicEndpoint}${separator}id=${song.id}`,
        {},
      )) as { item?: SongItem };
      if (requestId === selectedSongRequestId.current && data.item)
        setSelectedSong(data.item);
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
      <div
        role="group"
        aria-label="Music library"
        className="flex rounded-2xl border border-slate-200 bg-white px-2 shadow-sm"
      >
        {(["Playlists", "Songs"] as const).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={section === name}
            onClick={() => setSection(name)}
            className={`flex min-h-12 flex-1 items-center justify-center gap-2 border-b-2 text-sm font-semibold ${section === name ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500"}`}
          >
            {name === "Playlists" ? (
              <ListMusic className="size-4" />
            ) : (
              <Music className="size-4" />
            )}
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
          onSongSelect={(song) =>
            void openSong({
              id: song.id,
              title: song.title,
              artist: song.artist,
              tempo: null,
              youtube_url: song.youtubeLink ?? null,
              lyrics: song.lyrics,
            })
          }
        />
      </div>
      {section === "Songs" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2">
            <MobileSearch
              label="Search titles or lyrics"
              value={query}
              onChange={changeSongSearch}
            />
            {canManageSongs ? (
              <button
                type="button"
                aria-expanded={open}
                aria-label={open ? "Close song form" : "Add song"}
                onClick={() => setOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-blue-600 px-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:bg-blue-800 sm:px-4"
              >
                {open ? (
                  <>
                    <X aria-hidden className="size-4" />
                    Close
                  </>
                ) : (
                  <>
                    <Plus aria-hidden className="size-4" />
                    Add song
                  </>
                )}
              </button>
            ) : null}
          </div>
          {canManageSongs && open ? (
            <form
              onSubmit={submit}
              className="grid gap-3 rounded-2xl border border-blue-100 bg-slate-50 p-4"
            >
              <label className="grid gap-1 text-xs font-semibold">
                Song title
                <input
                  required
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-xs font-semibold">
                  Artist
                  <input
                    value={artist}
                    onChange={(event) => setArtist(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Tempo (BPM)
                  <input
                    type="number"
                    min={1}
                    max={400}
                    value={tempo}
                    onChange={(event) => setTempo(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
                  />
                </label>
              </div>
              <button
                disabled={busy}
                className="rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {busy ? "Saving…" : "Save song"}
              </button>
            </form>
          ) : null}
          {visibleSongs.length ? (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {visibleSongs.map((song) => (
                <MobileMusicRow
                  key={song.id}
                  id={song.id}
                  title={song.title}
                  icon={Music}
                  onOpen={() => void openSong(song)}
                >
                  {song.tempo || song.archived ? (
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      {song.tempo ? (
                        <span className="rounded-md bg-blue-50 px-1.5 py-0.5 font-medium text-blue-700">
                          {song.tempo} BPM
                        </span>
                      ) : null}
                      {song.archived ? (
                        <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800">
                          Archived
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                </MobileMusicRow>
              ))}
            </ul>
          ) : null}
          {state === "loading" ? (
            <p role="status" className="text-center text-sm text-slate-600">
              Loading songs…
            </p>
          ) : onMore ? (
            <button
              className="w-full rounded-xl border border-blue-200 bg-white text-sm font-semibold text-blue-700"
              onClick={onMore}
            >
              {state === "failed"
                ? "Couldn’t load songs. Retry"
                : "Show more songs"}
            </button>
          ) : null}
          {!songs.length && state === "ready" ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-center">
              <Music
                aria-hidden
                className="mx-auto mb-3 size-7 text-blue-600"
              />
              <p role="status" className="text-sm font-semibold text-blue-950">
                {query ? "No matching songs" : "No songs yet"}
              </p>
              {query ? (
                <button
                  type="button"
                  className="text-sm font-semibold text-blue-600 hover:underline"
                  onClick={() => changeSongSearch("")}
                >
                  Clear search
                </button>
              ) : null}
            </div>
          ) : null}
          {songs.length ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                {(currentSongPage - 1) * songPageSize + 1}–
                {Math.min(currentSongPage * songPageSize, songs.length)} of{" "}
                {songs.length}
              </span>
              <label className="flex items-center gap-2">
                Per page
                <select
                  value={songPageSize}
                  onChange={(event) => {
                    setSongPageSize(Number(event.target.value));
                    setSongPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5"
                >
                  {[5, 10, 20].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              {songPageCount > 1 ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={currentSongPage === 1}
                    onClick={() => setSongPage(currentSongPage - 1)}
                    className="grid size-11 place-items-center rounded-xl border border-slate-200 bg-white text-blue-700 enabled:hover:bg-blue-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  Page {currentSongPage} of {songPageCount}
                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={currentSongPage === songPageCount}
                    onClick={() => setSongPage(currentSongPage + 1)}
                    className="grid size-11 place-items-center rounded-xl border border-slate-200 bg-white text-blue-700 enabled:hover:bg-blue-50 disabled:opacity-40"
                  >
                    <ChevronRight className="size-4" />
                  </button>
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

function LyricsReader({
  song,
  onClose,
}: {
  song: SongItem;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState(18);
  const lyrics = song.lyrics?.trim();

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-label={song.title + " lyrics"}
      onCancel={onClose}
      className="fixed inset-0 m-auto mb-0 max-h-[92dvh] w-full max-w-xl rounded-t-3xl bg-white text-slate-800 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm sm:mb-auto sm:rounded-3xl"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex shrink-0 items-start gap-3 border-b border-blue-100 bg-linear-to-br from-blue-50 to-indigo-50/50 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-blue-700">
              <Music aria-hidden className="size-4" /> Lyrics
            </div>
            <h2 className="max-h-[16dvh] overflow-y-auto text-xl font-bold leading-tight text-blue-950 [overflow-wrap:anywhere]">
              {song.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close lyrics"
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-slate-600 shadow-sm hover:text-blue-700"
          >
            <X className="size-5" />
          </button>
        </header>
        <div
          tabIndex={0}
          className="min-h-0 space-y-6 overflow-y-auto overscroll-contain px-5 py-6 leading-[1.75] [overflow-wrap:anywhere] sm:px-8"
          style={{ fontSize: size }}
        >
          {lyrics ? (
            lyrics.split(/\r?\n(?:[ \t]*\r?\n)+/).map((verse, index) => (
              <p key={index} className="whitespace-pre-wrap">
                {verse}
              </p>
            ))
          ) : (
            <p className="py-8 text-center text-sm text-slate-500">
              No lyrics available.
            </p>
          )}
        </div>
        {lyrics || song.youtube_url ? (
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {lyrics ? (
              <div
                role="group"
                aria-label="Lyrics text size"
                className="flex items-center divide-x divide-slate-100 rounded-xl border border-slate-200 bg-white font-semibold text-blue-700"
              >
                <button
                  type="button"
                  aria-label="Decrease text size"
                  disabled={size <= 14}
                  onClick={() => setSize(size - 2)}
                  className="size-11 text-sm disabled:opacity-40"
                >
                  A−
                </button>
                <button
                  type="button"
                  aria-label="Increase text size"
                  disabled={size >= 30}
                  onClick={() => setSize(size + 2)}
                  className="size-11 text-lg disabled:opacity-40"
                >
                  A+
                </button>
              </div>
            ) : null}
            {song.youtube_url ? (
              <a
                href={song.youtube_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue-700 hover:underline"
              >
                Listen on YouTube{" "}
                <ExternalLink aria-hidden className="size-4" />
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
            <button
              key={label}
              aria-pressed={personal === Boolean(index)}
              onClick={() => setPersonal(Boolean(index))}
              className="flex-1 rounded-lg text-slate-600 aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {showAdminFinance && !personal ? (
        <AdminFinanceView adminFinance={adminFinance} />
      ) : null}
      {showContributions && personal ? (
        <MobileContributions request={request} />
      ) : null}
    </div>
  );
}

function AdminFinanceView({
  adminFinance,
}: {
  adminFinance: AdminFinanceData | null;
}) {
  const tabs = [
    "overview",
    "settings",
    "contributions",
    "payments",
    "partners",
    "expenses",
  ] as const;
  const [section, setSection] = useState<(typeof tabs)[number]>("overview");
  const money = (value: number) => value.toLocaleString() + " RWF";
  const labels: Record<(typeof tabs)[number], string> = {
    overview: "Overview",
    settings: "Settings",
    contributions: "Contrib.",
    payments: "Payments",
    partners: "Partners",
    expenses: "Expenses",
  };
  const [termYear, setTermYear] = useState("2027");
  const [termCount, setTermCount] = useState(3);
  const [termAllocations, setTermAllocations] = useState([40, 30, 30]);
  const payments = adminFinance?.payments ?? [];
  const expenses = adminFinance?.expenses ?? [];
  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Finance sections"
        className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-sm"
      >
        {tabs.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={section === tab}
            onClick={() => setSection(tab)}
            className={`min-h-10 shrink-0 rounded-xl px-3 text-[11px] font-bold ${section === tab ? "bg-blue-700 text-white" : "text-slate-600"}`}
          >
            {labels[tab]}
          </button>
        ))}
      </div>
      {section === "overview" ? (
        <>
          {adminFinance ? (
            <div className="grid grid-cols-2 gap-2.5">
              <FinanceMetric
                label="Payments received"
                value={money(
                  payments.reduce((sum, item) => sum + item.amount, 0),
                )}
                tone="emerald"
              />
              <FinanceMetric
                label="Expenses"
                value={money(
                  expenses.reduce((sum, item) => sum + item.amount, 0),
                )}
                tone="rose"
              />
              <FinanceMetric
                label="Active events"
                value={String(adminFinance.events.length)}
                tone="blue"
              />
              <FinanceMetric
                label="Contributions"
                value={String(adminFinance.contributions.length)}
                tone="amber"
              />
            </div>
          ) : null}
          {adminFinance ? (
            <FinanceList title="Recent Payments">
              {payments.slice(0, 8).map((item) => (
                <FinanceRow
                  key={item.id}
                  title={item.member}
                  meta={`${item.date} · ${item.method}`}
                  amount={money(item.amount)}
                />
              ))}
            </FinanceList>
          ) : null}
        </>
      ) : null}
      {section === "settings" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between">
            <h2 className="text-lg font-bold">
              Contribution allocation per Term
            </h2>
            <span className="rounded-lg bg-blue-50 p-2 text-blue-700">⚙</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="text-[10px] font-semibold text-slate-600">
              SELECT YEAR
              <select
                value={termYear}
                onChange={(event) => setTermYear(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm"
              >
                <option>2027</option>
                <option>2026</option>
                <option>2028</option>
              </select>
            </label>
            <label className="text-[10px] font-semibold text-slate-600">
              NUMBER OF TERMS
              <div className="mt-1 flex items-center rounded-lg border border-slate-200">
                <button
                  onClick={() => setTermCount(Math.max(1, termCount - 1))}
                  className="px-3 py-2"
                >
                  −
                </button>
                <b className="flex-1 text-center text-sm">{termCount}</b>
                <button
                  onClick={() => setTermCount(Math.min(6, termCount + 1))}
                  className="px-3 py-2"
                >
                  ＋
                </button>
              </div>
            </label>
          </div>
          <label className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs font-semibold">
            Member commitments
            <input type="checkbox" className="size-5 accent-blue-600" />
          </label>
          <p className="mt-3 rounded-lg bg-blue-50 p-3 text-[10px] text-blue-700">
            Viewing settings for {termYear}
          </p>
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
            <b className="text-xs">Term Distribution</b>
            <button
              onClick={() =>
                setTermAllocations(
                  Array.from({ length: termCount }, () =>
                    Math.floor(100 / termCount),
                  ).map((value, index, array) =>
                    index === array.length - 1
                      ? 100 - value * (array.length - 1)
                      : value,
                  ),
                )
              }
              className="rounded-lg bg-blue-50 px-3 py-2 text-[10px] font-bold text-blue-700"
            >
              ▦ Distribute Evenly
            </button>
          </div>
          <div className="mt-3 space-y-3">
            {Array.from({ length: termCount }, (_, index) => (
              <label
                key={index}
                className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-xs"
              >
                <span className="grid size-6 place-items-center rounded bg-slate-100">
                  {index + 1}
                </span>
                <span className="flex-1">
                  Term {index + 1} (%)
                  <input
                    type="number"
                    value={termAllocations[index] ?? 0}
                    onChange={(event) =>
                      setTermAllocations((current) =>
                        current.map((value, itemIndex) =>
                          itemIndex === index
                            ? Number(event.target.value)
                            : value,
                        ),
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-sm"
                  />
                </span>
              </label>
            ))}
          </div>
        </section>
      ) : null}
      {section === "contributions" && adminFinance ? (
        <>
          <MobileContributionManagement data={adminFinance} />
          <div className="hidden">
            <FinanceList title="Member Contributions">
              {adminFinance.contributions.map((item) => (
                <FinanceRow
                  key={item.id}
                  title={item.member}
                  meta={`${item.year} · ${item.status}`}
                  amount={money(item.annual_amount)}
                />
              ))}
            </FinanceList>
          </div>
        </>
      ) : null}
      {section === "payments" && adminFinance ? (
        <>
          <MobilePaymentsManagement payments={payments} />
          {/* <FinanceList title="All Completed Payments">
          {payments.map((item) => (
            <FinanceRow
              key={item.id}
              title={item.member}
              meta={`${item.date} · ${item.method}`}
              amount={money(item.amount)}
            />
          ))}
        </FinanceList> */}
        </>
      ) : null}
      {false && section === "partners" && adminFinance ? (
        <FinanceList title="Active Contribution Events">
          {adminFinance?.events.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-slate-100 p-3"
            >
              <b className="text-sm">{item.title}</b>
              {item.description ? (
                <p className="mt-1 text-xs text-slate-600">
                  {item.description}
                </p>
              ) : null}
              <p className="mt-2 text-xs font-semibold text-blue-700">
                Goal: {money(item.goal_amount)} · Suggested:{" "}
                {money(item.suggested_amount)}
              </p>
            </article>
          ))}
        </FinanceList>
      ) : null}
      {section === "partners" && adminFinance ? (
        <MobilePartnersManagement contributions={adminFinance.contributions} />
      ) : null}
      {section === "expenses" && adminFinance ? (
        <MobileExpensesManagement expenses={expenses} />
      ) : null}
      {section === "expenses" && adminFinance ? (
        <FinanceList title="Expenses">
          {expenses.map((item) => (
            <FinanceRow
              key={item.id}
              title={item.category || "Expense"}
              meta={`${item.date || "No date"} · ${item.status}`}
              amount={money(item.amount)}
              tone="rose"
            />
          ))}
        </FinanceList>
      ) : null}
    </div>
  );
}

function MobilePartnersManagement({
  contributions,
}: {
  contributions: AdminFinanceData["contributions"];
}) {
  const [search, setSearch] = useState("");
  const partners = Array.from(
    new Map(contributions.map((item) => [item.member, item])).values(),
  ).filter((item) => item.member.toLowerCase().includes(search.toLowerCase()));
  const commitments = partners.reduce(
    (sum, item) => sum + item.annual_amount,
    0,
  );
  const received = partners.reduce(
    (sum, item) => sum + (item.paid_amount ?? 0),
    0,
  );
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Partners</h2>
        <button
          type="button"
          className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"
        >
          ＋ Add Partner
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[10px] text-slate-500">
          From
          <input
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
          />
        </label>
        <label className="text-[10px] text-slate-500">
          To
          <input
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
          />
        </label>
      </div>
      <button
        type="button"
        className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
      >
        ▣ Export Excel
      </button>
      <div className="grid grid-cols-2 gap-2">
        <FinanceMetric
          label="Total Partners"
          value={String(partners.length)}
          tone="blue"
        />
        <FinanceMetric
          label="Total Commitments"
          value={moneyShort(commitments)}
          tone="rose"
        />
        <FinanceMetric
          label="Total Received"
          value={moneyShort(received)}
          tone="emerald"
        />
        <FinanceMetric
          label="Total Pending Commitments"
          value={moneyShort(Math.max(0, commitments - received))}
          tone="amber"
        />
      </div>
      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by partner name or phone..."
        className="w-full rounded-lg border border-slate-200 p-2.5 text-sm"
      />
      <p className="text-xs text-slate-500">{partners.length} partners found</p>
      <div className="space-y-2">
        {partners.map((item) => (
          <article
            key={item.id}
            className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs"
          >
            <div>
              <p className="font-semibold">{item.member}</p>
              <p className="text-slate-500">{item.family || "—"}</p>
            </div>
            <div>
              <p className="text-slate-500">Commitment</p>
              <p className="font-semibold">
                RWF {item.annual_amount.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Received</p>
              <p className="font-semibold text-emerald-600">
                RWF {(item.paid_amount ?? 0).toLocaleString()}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function MobileExpensesManagement({
  expenses,
}: {
  expenses: AdminFinanceData["expenses"];
}) {
  const [status, setStatus] = useState("all");
  const [approver, setApprover] = useState("all");
  const approvers = Array.from(
    new Set(
      expenses
        .map((item) => item.approver)
        .filter((name): name is string => Boolean(name)),
    ),
  );
  const filtered = expenses.filter(
    (item) =>
      (status === "all" || item.status === status) &&
      (approver === "all" || item.approver === approver),
  );
  const total = filtered.reduce((sum, item) => sum + item.amount, 0);
  const approved = filtered
    .filter((item) => item.status === "approved")
    .reduce((sum, item) => sum + item.amount, 0);
  const pending = filtered
    .filter((item) => item.status === "pending")
    .reduce((sum, item) => sum + item.amount, 0);
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[10px] text-slate-500">
          From
          <input
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
          />
        </label>
        <label className="text-[10px] text-slate-500">
          To
          <input
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
          />
        </label>
      </div>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Expenses</h2>
        <button
          type="button"
          className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white"
        >
          ＋ New Expense
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <FinanceMetric label="Total" value={moneyShort(total)} tone="blue" />
        <FinanceMetric
          label="Pending"
          value={moneyShort(pending)}
          tone="amber"
        />
        <FinanceMetric
          label="Approved"
          value={moneyShort(approved)}
          tone="emerald"
        />
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <label className="text-xs text-slate-600">
          Status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
          </select>
        </label>
        <label className="mt-3 block text-xs text-slate-600">
          Approver
          <select
            value={approver}
            onChange={(event) => setApprover(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
          >
            <option value="all">All Approvers</option>
            {approvers.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setStatus("all");
            setApprover("all");
          }}
          className="mt-2 text-xs text-slate-500"
        >
          Reset
        </button>
      </div>
      <div className="space-y-2">
        {filtered.map((item, index) => (
          <article
            key={item.id}
            className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
          >
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>
                #{index + 1} · {item.date || "—"}
              </span>
              <span
                className={`rounded-full px-2 py-1 ${item.status === "approved" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}
              >
                {item.status}
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold">
              {item.description || item.category || "Expense"}
            </p>
            <p className="mt-1 text-base font-bold text-blue-700">
              RWF {item.amount.toLocaleString()}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

function moneyShort(value: number) {
  return `RWF ${value.toLocaleString()}`;
}

function MobilePaymentsManagement({
  payments,
}: {
  payments: AdminFinanceData["payments"];
}) {
  const [search, setSearch] = useState("");
  const [details, setDetails] = useState<
    AdminFinanceData["payments"][number] | null
  >(null);
  const [editingPayment, setEditingPayment] = useState<
    AdminFinanceData["payments"][number] | null
  >(null);
  const filtered = payments.filter((payment) =>
    payment.member.toLowerCase().includes(search.toLowerCase()),
  );
  const total = filtered.reduce((sum, payment) => sum + payment.amount, 0);
  return (
    <section className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[10px] text-slate-500">
          From
          <input
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
          />
        </label>
        <label className="text-[10px] text-slate-500">
          To
          <input
            type="date"
            className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
          />
        </label>
      </div>
      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by member name..."
        className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
      />
      <button className="hidden rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">
        ▣ Export Excel
      </button>
      <div className="grid grid-cols-2 gap-2">
        <FinanceMetric
          label="Total Payments"
          value={`RWF ${total.toLocaleString()}`}
          tone="blue"
        />
        <FinanceMetric
          label="Total Transactions"
          value={String(filtered.length)}
          tone="emerald"
        />
      </div>
      <div className="space-y-2">
        {filtered.map((payment, index) => (
          <article
            key={payment.id}
            className="rounded-xl border border-slate-100 bg-white p-3 shadow-sm"
          >
            <div className="flex justify-between">
              <span className="text-[10px] text-slate-400">
                #{index + 1}　{payment.date}
              </span>
              <span className="rounded-full bg-purple-50 px-2 py-1 text-[10px] text-purple-600">
                {payment.method}
              </span>
            </div>
            <h3 className="mt-2 text-sm font-semibold">{payment.member}</h3>
            <p className="text-[10px] text-slate-500">
              Year {payment.year} · {payment.method}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-600">
                RWF {payment.amount.toLocaleString()}
              </span>
              <span className="flex gap-3 text-[0px] text-blue-600">
                <button
                  type="button"
                  onClick={() => setDetails(payment)}
                  aria-label="Payment details"
                >
                  <Receipt className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingPayment(payment)}
                  aria-label="Edit payment"
                >
                  <Pencil className="size-4" />
                </button>
                ⌕　✎　
                <button type="button" aria-label="Delete payment">
                  <Trash2 className="size-4 text-red-500" />
                </button>
              </span>
            </div>
          </article>
        ))}
      </div>
      {details ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold">Payment Details</h2>
              <button
                type="button"
                onClick={() => setDetails(null)}
                aria-label="Close"
              >
                <X className="size-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-emerald-700">
              <p className="text-[10px]">Payment Amount</p>
              <p className="text-lg font-extrabold">
                RWF {details.amount.toLocaleString()}
              </p>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <dt className="text-slate-500">Member</dt>
                <dd className="font-semibold">{details.member}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Term</dt>
                <dd>{details.term ? `Term ${details.term}` : "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Year</dt>
                <dd>{details.year}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Payment Date</dt>
                <dd>{details.date}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Payment Method</dt>
                <dd>{details.method}</dd>
              </div>
            </dl>
            <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs">
              <p className="text-slate-500">Notes</p>
              <p>{details.notes || "No notes"}</p>
            </div>
            <div className="mt-4 text-xs">
              <p className="text-slate-500">Recorded By</p>
              <p className="font-medium">{details.recorded_by || "—"}</p>
            </div>
          </div>
        </div>
      ) : null}
      {editingPayment ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center">
          <div className="max-h-[95vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold">Edit Payment</h2>
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                aria-label="Close"
              >
                <X className="size-5 text-slate-400" />
              </button>
            </div>
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
              <p className="text-slate-500">Member</p>
              <p className="font-semibold">{editingPayment.member}</p>
              <p className="text-slate-500">Year {editingPayment.year}</p>
            </div>
            <label className="mt-4 block text-xs text-slate-600">
              Term
              <select
                defaultValue={editingPayment.term ?? 1}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
              >
                <option value={1}>Term 1</option>
                <option value={2}>Term 2</option>
                <option value={3}>Term 3</option>
              </select>
            </label>
            <label className="mt-3 block text-xs text-slate-600">
              Amount
              <input
                defaultValue={editingPayment.amount}
                type="number"
                className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
              />
            </label>
            <label className="mt-3 block text-xs text-slate-600">
              Payment Method
              <select
                defaultValue={editingPayment.method}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
              >
                <option>Cash</option>
                <option>Mobile Money</option>
                <option>Bank Transfer</option>
                <option>Card</option>
              </select>
            </label>
            <label className="mt-3 block text-xs text-slate-600">
              Payment Date
              <input
                defaultValue={editingPayment.date}
                type="date"
                className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
              />
            </label>
            <label className="mt-3 block text-xs text-slate-600">
              Reference number
              <input className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm" />
            </label>
            <label className="mt-3 block text-xs text-slate-600">
              Notes
              <textarea
                defaultValue={editingPayment.notes ?? ""}
                rows={3}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
              />
            </label>
            <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-bold text-white"
              >
                Save Payment
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function MobileContributionManagement({ data }: { data: AdminFinanceData }) {
  const [search, setSearch] = useState("");
  const [familyFilter, setFamilyFilter] = useState("all");
  const [memberSearch, setMemberSearch] = useState("");
  const defaultFinanceYear =
    new Date().getMonth() >= 10
      ? new Date().getFullYear()
      : new Date().getFullYear() - 1;
  const [dateFrom, setDateFrom] = useState(`${defaultFinanceYear}-11-01`);
  const [dateTo, setDateTo] = useState(`${defaultFinanceYear + 1}-10-31`);
  const [editing, setEditing] = useState<
    AdminFinanceData["contributions"][number] | null
  >(null);
  const [draftAmount, setDraftAmount] = useState("");
  const [draftYear, setDraftYear] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [recording, setRecording] = useState<
    AdminFinanceData["contributions"][number] | null
  >(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [details, setDetails] = useState<
    AdminFinanceData["contributions"][number] | null
  >(null);
  const totalExpected = data.contributions.reduce(
    (sum, item) => sum + item.annual_amount,
    0,
  );
  const totalReceived = data.contributions.reduce(
    (sum, item) => sum + (item.paid_amount ?? 0),
    0,
  );
  const filtered = data.contributions.filter(
    (item) =>
      item.member.toLowerCase().includes(search.toLowerCase()) &&
      (familyFilter === "all" ||
        (item.family ?? "Unassigned") === familyFilter),
  );
  const families =
    data.families ??
    Array.from(
      new Set(
        data.contributions
          .map((item) => item.family)
          .filter((family): family is string => Boolean(family)),
      ),
    );
  const memberOptions = data.contributions.filter((item) =>
    item.member.toLowerCase().includes(memberSearch.toLowerCase()),
  );

  return (
    <>
      <section className="space-y-2">
        <div className="hidden flex gap-1 rounded-xl bg-slate-100 p-1 text-[11px] font-semibold">
          <button className="flex-1 rounded-lg bg-white px-2 py-2 text-blue-700 shadow-sm"></button>
          <button className="flex-1 rounded-lg px-2 py-2 text-slate-600"></button>
        </div>
        <button className="hidden rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
          ⊕ Opening Balance
        </button>
        <h2 className="text-[13px] font-bold text-slate-900">
          Member Contributions
        </h2>

        <div className="grid grid-cols-2 gap-1">
          <FinanceMetric
            label="Expected Amount"
            value={`RWF ${totalExpected.toLocaleString()}`}
            tone="blue"
          />
          <FinanceMetric
            label="Total Received"
            value={`RWF ${totalReceived.toLocaleString()}`}
            tone="emerald"
          />
          <FinanceMetric
            label="Pending Amount"
            value={`RWF ${Math.max(0, totalExpected - totalReceived).toLocaleString()}`}
            tone="amber"
          />
          <FinanceMetric
            label="Contribution Rate"
            value={`${totalExpected ? ((totalReceived / totalExpected) * 100).toFixed(1) : "0"}%`}
            tone="rose"
          />
        </div>

        <div className="grid grid-cols-2 gap-1">
          <label className="text-[10px] text-slate-500">
            From date
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"
            />
          </label>
          <label className="text-[10px] text-slate-500">
            To date
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2">
          <button
            className="hidden flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-[0px] text-white shadow-sm"
            aria-label="Export contributions"
          >
            <Receipt size={16} />▧
          </button>
          <button
            className="hidden flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-[0px] text-white shadow-sm"
            aria-label="Record payment"
          >
            <Link2 size={16} />♧
          </button>
          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-[0px] text-white shadow-sm"
            aria-label="Add contribution"
            onClick={() => {
              setMemberSearch("");
              setEditing({
                id: 0,
                user_id: 0,
                member: "",
                family: undefined,
                annual_amount: 0,
                paid_amount: 0,
                term_amounts: {},
                status: "active",
                year: new Date().getFullYear() + 1,
              });
              setDraftAmount("0");
              setDraftYear(String(new Date().getFullYear() + 1));
              setDraftNotes("");
            }}
          >
            <Plus size={17} />⊕
          </button>
        </div>

        <select
          value={familyFilter}
          onChange={(event) => setFamilyFilter(event.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
        >
          <option value="all">All Families</option>
          {families.map((family) => (
            <option key={family} value={family}>
              {family}
            </option>
          ))}
        </select>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by member name..."
          className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
        />
        <p className="text-[10px] text-slate-500">
          {filtered.length} contribution records found
        </p>

        <div className="space-y-2">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
            >
              <h3 className="text-sm font-semibold text-slate-900">
                {item.member}
              </h3>
              <p className="text-[10px] text-slate-500">
                {item.family ?? "No family assigned"}
              </p>
              {[40, 30, 30].map((share, index) => (
                <div key={index} className="mt-3">
                  <div className="flex justify-between text-[10px]">
                    <span>TERM {index + 1}</span>
                    <b className="text-emerald-600">
                      RWF{" "}
                      {(item.term_amounts?.[index + 1] ?? 0).toLocaleString()}{" "}
                      <span className="font-normal text-slate-400">
                        / RWF{" "}
                        {Math.round(
                          (item.annual_amount * share) / 100,
                        ).toLocaleString()}
                      </span>
                    </b>
                  </div>
                  <div className="mt-1 h-1 rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{
                        width: `${Math.min(100, item.annual_amount ? (((item.term_amounts?.[index + 1] ?? 0) / item.annual_amount) * 10000) / share : 0)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[10px]">
                <span>PROGRESS</span>
                <b className="text-purple-600">
                  {item.annual_amount
                    ? (
                        ((item.paid_amount ?? 0) / item.annual_amount) *
                        100
                      ).toFixed(1)
                    : "0.0"}
                  %
                </b>
                <span className="text-slate-400">
                  RWF {(item.paid_amount ?? 0).toLocaleString()} / RWF{" "}
                  {item.annual_amount.toLocaleString()}
                </span>
              </div>
              <div className="mt-1 h-1 rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-purple-600"
                  style={{
                    width: `${Math.min(100, item.annual_amount ? ((item.paid_amount ?? 0) / item.annual_amount) * 100 : 0)}%`,
                  }}
                />
              </div>
              <div className="mt-3 flex items-center gap-4 border-t border-slate-100 pt-2">
                <span className="text-[10px] text-slate-500">ACTIONS</span>
                <button
                  type="button"
                  className="text-blue-600"
                  aria-label={`Edit ${item.member}`}
                  onClick={() => {
                    setEditing(item);
                    setDraftAmount(String(item.annual_amount));
                    setDraftYear(String(item.year));
                    setDraftNotes("");
                  }}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  className="text-emerald-600"
                  aria-label={`Record payment for ${item.member}`}
                  onClick={() => {
                    setRecording(item);
                    setPaymentAmount("");
                    setPaymentNotes("");
                  }}
                >
                  <HandCoins size={15} />
                </button>
                <button
                  type="button"
                  className="text-orange-500"
                  aria-label={`View contribution history for ${item.member}`}
                  onClick={() => setDetails(item)}
                >
                  <FileText size={15} />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
      {editing ? (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:justify-center">
          <div className="w-full rounded-t-2xl bg-white shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-bold text-slate-900">
                Set Annual Contribution
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-xl text-slate-400"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="space-y-3 p-4">
              <label
                className={`${editing.id === 0 ? "hidden" : "block"} text-xs font-medium text-slate-600`}
              >
                Select Member
                <div className="mt-1 flex items-center rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <span className="mr-2 text-slate-400">⌕</span>
                  {editing.member}
                  <button
                    type="button"
                    className="ml-auto text-[11px] text-red-500"
                    onClick={() => setEditing(null)}
                  >
                    Remove
                  </button>
                </div>
              </label>
              <div
                className={`${editing.id === 0 ? "hidden" : "block"} rounded-lg bg-blue-50 px-2 py-2 text-xs text-slate-700`}
              >
                {editing.member}
                <button
                  type="button"
                  className="float-right text-red-500"
                  onClick={() => setEditing(null)}
                >
                  Remove
                </button>
              </div>
              {!editing.member ? (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-600">
                    Select Member
                    <input
                      value={memberSearch}
                      onChange={(event) => setMemberSearch(event.target.value)}
                      placeholder="Search member by name..."
                      className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                    />
                  </label>
                  <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200">
                    {memberOptions.slice(0, 8).map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        className="block w-full border-b border-slate-100 px-3 py-2 text-left text-xs last:border-0 hover:bg-blue-50"
                        onClick={() => {
                          setEditing({ ...editing, ...member });
                          setMemberSearch(member.member);
                        }}
                      >
                        {member.member}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <label className="block text-xs font-medium text-slate-600">
                Annual Amount (RWF)
                <input
                  value={draftAmount}
                  onChange={(event) => setDraftAmount(event.target.value)}
                  type="number"
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Year
                <input
                  value={draftYear}
                  onChange={(event) => setDraftYear(event.target.value)}
                  type="number"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 p-2.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Notes
                <textarea
                  value={draftNotes}
                  onChange={(event) => setDraftNotes(event.target.value)}
                  placeholder="Add any notes about this contribution..."
                  className="mt-1 min-h-14 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </label>
            </div>
            <div className="flex gap-2 border-t border-slate-100 p-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"
              >
                Set Contribution
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {recording ? (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:justify-center">
          <div className="max-h-[95vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-bold text-slate-900">
                Record Payment
              </h2>
              <button
                type="button"
                onClick={() => setRecording(null)}
                className="text-xl text-slate-400"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="space-y-3 p-4">
              <label className="block text-xs font-medium text-slate-600">
                Select Member
                <div className="mt-1 flex items-center rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  ⌕　{recording.member}
                  <button
                    type="button"
                    className="ml-auto text-[11px] text-red-500"
                  >
                    Change
                  </button>
                </div>
              </label>
              <div className="rounded-lg bg-blue-50 px-2 py-2 text-xs text-slate-700">
                {recording.member}
                <button type="button" className="float-right text-red-500">
                  Change
                </button>
              </div>
              <label className="block text-xs font-medium text-slate-600">
                Term
                <select className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm">
                  <option>Term 1</option>
                  <option>Term 2</option>
                  <option>Term 3</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Amount
                <input
                  value={paymentAmount}
                  onChange={(event) => setPaymentAmount(event.target.value)}
                  type="number"
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Year
                <input
                  value={recording.year}
                  readOnly
                  className="mt-1 w-full rounded-lg border-0 bg-slate-100 p-2.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Payment Method
                <select className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm">
                  <option>Cash</option>
                  <option>Mobile Money</option>
                  <option>Bank Transfer</option>
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Payment Date
                <input
                  type="date"
                  defaultValue={new Date().toISOString().slice(0, 10)}
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Reference number
                <input
                  placeholder="Receipt or transaction #"
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Notes
                <textarea
                  value={paymentNotes}
                  onChange={(event) => setPaymentNotes(event.target.value)}
                  placeholder="Add any notes about this payment..."
                  className="mt-1 min-h-14 w-full rounded-lg border border-slate-200 p-2.5 text-sm"
                />
              </label>
            </div>
            <div className="flex gap-2 border-t border-slate-100 p-3">
              <button
                type="button"
                onClick={() => setRecording(null)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setRecording(null)}
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"
              >
                Submit Payment
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {details ? (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-900/40 sm:items-center sm:justify-center">
          <div className="max-h-[95vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-bold">Contribution Details</h2>
              <button
                type="button"
                onClick={() => setDetails(null)}
                className="text-xl text-slate-400"
              >
                ×
              </button>
            </div>
            <div className="space-y-3 p-4">
              <p className="text-sm font-semibold">{details.member}</p>
              <div className="rounded-lg bg-blue-50 p-3">
                <span className="text-[10px] text-slate-500">
                  Annual Amount
                </span>
                <b className="block text-base text-blue-600">
                  RWF {details.annual_amount.toLocaleString()}
                </b>
              </div>
              <div className="rounded-lg bg-emerald-50 p-3">
                <span className="text-[10px] text-slate-500">Total Paid</span>
                <b className="block text-base text-emerald-600">
                  RWF {(details.paid_amount ?? 0).toLocaleString()}
                </b>
              </div>
              <div className="rounded-lg bg-purple-50 p-3">
                <span className="text-[10px] text-slate-500">Outstanding</span>
                <b className="block text-base text-purple-600">
                  RWF{" "}
                  {Math.max(
                    0,
                    details.annual_amount - (details.paid_amount ?? 0),
                  ).toLocaleString()}
                </b>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="flex justify-between text-xs">
                  <span>Overall Progress</span>
                  <b className="text-purple-600">
                    {details.annual_amount
                      ? (
                          ((details.paid_amount ?? 0) / details.annual_amount) *
                          100
                        ).toFixed(1)
                      : "0.0"}
                    %
                  </b>
                </div>
                <div className="mt-2 h-1 rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-purple-600"
                    style={{
                      width: `${Math.min(100, details.annual_amount ? ((details.paid_amount ?? 0) / details.annual_amount) * 100 : 0)}%`,
                    }}
                  />
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <h3 className="border-b px-3 py-3 text-sm font-semibold">
                  Term Summary
                </h3>
                {[40, 30, 30].map((share, index) => {
                  const target = Math.round(
                    (details.annual_amount * share) / 100,
                  );
                  const paid = details.term_amounts?.[index + 1] ?? 0;
                  return (
                    <div
                      key={index}
                      className="grid grid-cols-4 border-b px-3 py-3 text-xs last:border-0"
                    >
                      <span>Term {index + 1}</span>
                      <span>RWF {target.toLocaleString()}</span>
                      <b className="text-emerald-600">
                        RWF {paid.toLocaleString()}
                      </b>
                      <span>
                        RWF {Math.max(0, target - paid).toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <h3 className="text-sm font-semibold">Payment Records</h3>
                <p className="mt-3 text-xs text-slate-500">
                  Payment records will appear here after payments are submitted.
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function FinanceMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "blue" | "emerald" | "rose" | "amber";
}) {
  const colors = {
    blue: "border border-slate-200 bg-white text-blue-700",
    emerald: "border border-slate-200 bg-white text-emerald-700",
    rose: "border border-slate-200 bg-white text-slate-800",
    amber: "border border-slate-200 bg-white text-slate-800",
  };
  return (
    <div className={`rounded-lg p-2 ${colors[tone]}`}>
      <p className="text-[8px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-0.5 text-xs font-bold tabular-nums">{value}</p>
    </div>
  );
}
function FinanceList({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-bold text-slate-900">{title}</h2>
      <div className="mt-2.5 grid gap-2">{children}</div>
    </section>
  );
}
function FinanceRow({
  title,
  meta,
  amount,
  tone = "emerald",
}: {
  title: string;
  meta: string;
  amount: string;
  tone?: "emerald" | "rose";
}) {
  return (
    <article className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
      <div>
        <b className="block text-xs text-slate-900">{title}</b>
        <span className="text-[11px] text-slate-500">{meta}</span>
      </div>
      <b
        className={`text-sm tabular-nums ${tone === "rose" ? "text-rose-700" : "text-emerald-700"}`}
      >
        {amount}
      </b>
    </article>
  );
}
