"use client";
import { useEffect, useMemo, useState } from "react";
import { MobileSearch } from "./mobile-search";
import { Bell, ChevronDown, Home, UserCircle, UserRound, UserRoundCheck, UserRoundX, Venus, Mars } from "lucide-react";

type User = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  joinedAt?: string;
  dateOfBirth?: string | null;
  province?: string | null;
  district?: string | null;
  sector?: string | null;
  cell?: string | null;
  village?: string | null;
  gender?: string | null;
  maritalStatus?: string | null;
  membershipType?: string | null;
  occupation?: string | null;
  skills?: string | null;
  status: string;
  roles: string[];
};
type Role = { id: number; displayName: string };
type Guest = { id: number; name: string; email: string; phone: string; status: string; joinedAt: string };
type EditData = { name: string; email: string; phone: string; dateOfBirth: string; province: string; district: string; sector: string; cell: string; village: string; gender: string; maritalStatus: string; membershipType: string; occupation: string; skills: string; status: string };
const emptyEditData: EditData = { name: "", email: "", phone: "", dateOfBirth: "", province: "", district: "", sector: "", cell: "", village: "", gender: "", maritalStatus: "", membershipType: "", occupation: "", skills: "", status: "active" };

export function MobileUsersManagementView({ token }: { token: string | null }) {
  const [users, setUsers] = useState<User[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [guestQuery, setGuestQuery] = useState("");
  const [guestStatus, setGuestStatus] = useState("");
  const [activeTab, setActiveTab] = useState<"users" | "guests">("users");
  const [role, setRole] = useState("");
  const [roleUser, setRoleUser] = useState<User | null>(null);
  const [viewUser, setViewUser] = useState<User | null>(null);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editData, setEditData] = useState<EditData>(emptyEditData);
  const [selectedRoles, setSelectedRoles] = useState<number[]>([]);
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/mobile/admin/users", {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    setUsers(data.users ?? []);
    setGuests(data.guests ?? []);
    setRoles(data.roles ?? []);
    setStats(data.stats ?? {});
  }
  useEffect(() => {
    if (token)
      load().catch((reason) =>
        setError(
          reason instanceof Error ? reason.message : "Unable to load users.",
        ),
      );
  }, [token]);
  const visible = useMemo(
    () =>
      users.filter(
        (user) =>
          (!role || user.roles.includes(role)) &&
          `${user.name} ${user.email}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [users, role, query],
  );
  const visibleGuests = useMemo(() => guests.filter((guest) => (!guestStatus || guest.status === guestStatus) && `${guest.name} ${guest.email} ${guest.phone}`.toLowerCase().includes(guestQuery.toLowerCase())), [guests, guestQuery, guestStatus]);
  async function saveRoles() {
    if (!roleUser) return;
    const response = await fetch("/api/mobile/admin/users", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        id: roleUser.id,
        action: "roles",
        roleIds: selectedRoles,
      }),
    });
    if (!response.ok) {
      setError((await response.json()).message);
      return;
    }
    setRoleUser(null);
    await load();
  }
  async function saveEdit() {
    if (!editUser) return;
    const response = await fetch("/api/mobile/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ id: editUser.id, ...editData }) });
    if (!response.ok) { setError((await response.json()).message); return; }
    setEditUser(null); await load();
  }
  const cards = [
    ["total", "TOTAL USERS"],
    ["active", "ACTIVE"],
    ["inactive", "INACTIVE"],
    ["permanent", "PERMANENT"],
    ["male", "MALE"],
    ["female", "FEMALE"],
  ] as const;
  const statIcons: Record<string, React.ReactNode> = { total: <UserRound className="size-4 text-blue-600" />, active: <UserRoundCheck className="size-4 text-emerald-600" />, inactive: <UserRoundX className="size-4 text-rose-600" />, permanent: <UserRound className="size-4 text-indigo-600" />, male: <Mars className="size-4 text-blue-600" />, female: <Venus className="size-4 text-pink-600" /> };
  return (
    <div className="min-h-full space-y-3 bg-[#f1f3f7] p-2">
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
        <button onClick={() => setActiveTab("users")} className={`rounded-lg py-2 text-xs font-semibold ${activeTab === "users" ? "bg-blue-50 text-blue-700" : "text-slate-600"}`}>
          Users
        </button>
        <button onClick={() => setActiveTab("guests")} className={`rounded-lg py-2 text-xs font-semibold ${activeTab === "guests" ? "bg-blue-50 text-blue-700" : "text-slate-600"}`}>
          Guests
        </button>
      </div>
      {activeTab === "users" ? <div className="grid grid-cols-2 gap-2">
        {cards.map(([key, label]) => (
          <div key={key} className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
            <span className="flex items-center gap-2 text-[8px] font-semibold text-slate-500"><span className="grid size-7 place-items-center rounded-full bg-slate-100">{statIcons[key]}</span>{label}</span>
            <b className="mt-1 block text-lg text-slate-900">{stats[key] ?? 0}</b>
          </div>
        ))}
      </div> : null}
      {activeTab === "users" ? <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="text-[11px] font-semibold text-slate-600">
          Search name or email
        </label>
        <MobileSearch label="Search..." value={query} onChange={setQuery} />
        <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
          <select
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className="rounded-lg bg-slate-50 px-2 py-2 text-sm"
          >
            <option value="">All Roles</option>
            {roles.map((item) => (
              <option key={item.id} value={item.displayName}>
                {item.displayName}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              setQuery("");
              setRole("");
            }}
            className="rounded-lg bg-slate-100 px-3 text-xs"
          >
            Reset
          </button>
        </div>
      </div> : <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="grid grid-cols-[1fr_auto] gap-2"><div><label className="text-[11px] font-semibold text-slate-600">Search guests</label><MobileSearch label="Name, email, or phone" value={guestQuery} onChange={setGuestQuery} /></div><label className="text-[11px] font-semibold text-slate-600">Status<select value={guestStatus} onChange={(e) => setGuestStatus(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-50 px-2 py-2 text-sm"><option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label></div><button onClick={() => { setGuestQuery(guestQuery.trim()); }} className="mt-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Search</button></div>}
      {error ? (
        <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {activeTab === "users" ? <div className="space-y-3">
        {visible.map((user) => (
          <article key={user.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-2">
              <div className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <b className="block text-sm">{user.name}</b>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
                <p className="mt-2 text-[11px] text-slate-500">
                  Phone: {user.phone || "-"}
                </p>
                <p className="text-[11px] text-slate-500">
                  Role: {user.roles.join(", ") || "-"}
                </p>
                <p className="text-[11px] text-slate-500">
                  Status: {user.status}
                </p>
              </div>
              <select
                onChange={(event) => {
                  if (event.target.value === "view") setViewUser(user);
                  if (event.target.value === "roles") {
                    setRoleUser(user);
                    setSelectedRoles(
                      roles
                        .filter((item) => user.roles.includes(item.displayName))
                        .map((item) => item.id),
                    );
                  }
                  if (event.target.value === "edit") {
                    setEditUser(user);
                    setEditData({ name: user.name, email: user.email, phone: user.phone ?? "", dateOfBirth: user.dateOfBirth ?? "", province: user.province ?? "", district: user.district ?? "", sector: user.sector ?? "", cell: user.cell ?? "", village: user.village ?? "", gender: user.gender ?? "", maritalStatus: user.maritalStatus ?? "", membershipType: user.membershipType ?? "", occupation: user.occupation ?? "", skills: user.skills ?? "", status: user.status });
                  }
                  event.currentTarget.value = "";
                }}
                className="rounded-lg bg-slate-50 px-2 py-1.5 text-xs"
              >
                <option value="">Action</option>
                <option value="view">View</option>
                <option value="edit">Edit</option>
                <option value="roles">Roles</option>
              </select>
            </div>
          </article>
        ))}
      </div> : <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="grid grid-cols-[1.4fr_1fr_auto] gap-2 border-b bg-slate-50 px-2 py-2 text-[10px] font-semibold uppercase text-slate-500"><span>Guest / Email</span><span>Phone</span><span>Status</span></div>{visibleGuests.map((guest) => <div key={guest.id} className="grid grid-cols-[1.4fr_1fr_auto] items-center gap-2 border-b border-slate-100 px-2 py-3"><div className="flex min-w-0 items-center gap-2"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-blue-600 text-[10px] font-bold text-white">{guest.name.slice(0, 2).toUpperCase()}</span><div className="min-w-0"><p className="text-xs font-medium text-slate-900">{guest.name}</p><p className="break-all text-[10px] text-slate-500">{guest.email}</p></div></div><span className="text-[10px] text-slate-600">{guest.phone}</span><span className={`rounded-full px-2 py-1 text-[10px] ${guest.status === "approved" ? "bg-emerald-100 text-emerald-700" : guest.status === "rejected" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>{guest.status}</span></div>)}</div>}
      {roleUser ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-4">
            <h3 className="font-bold">Roles: {roleUser.name}</h3>
            {roles.map((item) => (
                <label key={item.id} className="flex gap-2 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedRoles.includes(item.id)}
                  onChange={() =>
                    setSelectedRoles((current) =>
                      current.includes(item.id)
                        ? current.filter((id) => id !== item.id)
                        : [...current, item.id],
                    )
                  }
                />
                {item.displayName}
              </label>
            ))}
            <button
              onClick={() => void saveRoles()}
              className="mt-3 w-full rounded-xl bg-blue-600 py-2 text-white"
            >
              Save roles
            </button>
            <button
              onClick={() => setRoleUser(null)}
              className="mt-2 w-full py-2 text-sm"
            >
              Close
            </button>
          </div>
        </div>
      ) : null}
      {viewUser ? <div className="fixed inset-0 z-50 bg-black/30 p-3"><div className="mx-auto flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white"><div className="flex items-center justify-between border-b px-4 py-3"><h3 className="font-bold text-slate-900">User Details</h3><button onClick={() => setViewUser(null)} className="text-xl text-slate-400">×</button></div><div className="overflow-y-auto p-4"><div className="text-center"><div className="mx-auto grid size-14 place-items-center rounded-full bg-blue-600 text-lg font-bold text-white">{viewUser.name.slice(0, 2).toUpperCase()}</div><h4 className="mt-3 font-bold text-slate-900">{viewUser.name}</h4><p className="text-xs text-slate-500">{viewUser.email}</p><div className="mt-2 flex justify-center gap-2"><span className="rounded-full bg-emerald-100 px-2 py-1 text-[11px] text-emerald-700">{viewUser.status}</span>{viewUser.roles.map((item) => <span key={item} className="rounded-full bg-amber-100 px-2 py-1 text-[11px] text-amber-700">{item}</span>)}</div></div><h5 className="mt-5 text-sm font-semibold text-slate-700">Personal Information</h5><div className="mt-2 grid gap-2">{[["Full Name", viewUser.name], ["Email Address", viewUser.email], ["Phone Number", viewUser.phone || "-"], ["Gender", viewUser.gender || "-"], ["Joined Date", viewUser.joinedAt ? new Date(viewUser.joinedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "-"], ["Date of Birth", viewUser.dateOfBirth || "-"], ["Marital Status", viewUser.maritalStatus || "-"], ["Membership Type", viewUser.membershipType || "-"], ["Province", viewUser.province || "-"], ["District", viewUser.district || "-"], ["Sector", viewUser.sector || "-"], ["Cell", viewUser.cell || "-"], ["Village", viewUser.village || "-"], ["Occupation", viewUser.occupation || "-"], ["Skills", viewUser.skills || "-"]].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] text-slate-500">{label}</p><p className="text-sm text-slate-900">{value}</p></div>)}</div></div></div></div> : null}
      {editUser ? <div className="fixed inset-0 z-50 bg-black/30 p-3"><div className="mx-auto flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white"><div className="flex items-center justify-between border-b px-4 py-3"><h3 className="font-bold">Edit User</h3><button onClick={() => setEditUser(null)} className="text-xl text-slate-400">×</button></div><div className="grid gap-2 overflow-y-auto p-4"><input placeholder="Full name" value={editData.name} onChange={(e) => setEditData({ ...editData, name: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input type="email" placeholder="Email" value={editData.email} onChange={(e) => setEditData({ ...editData, email: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input placeholder="Phone" value={editData.phone} onChange={(e) => setEditData({ ...editData, phone: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input type="date" value={editData.dateOfBirth} onChange={(e) => setEditData({ ...editData, dateOfBirth: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input placeholder="Province" value={editData.province} onChange={(e) => setEditData({ ...editData, province: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input placeholder="District" value={editData.district} onChange={(e) => setEditData({ ...editData, district: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input placeholder="Sector" value={editData.sector} onChange={(e) => setEditData({ ...editData, sector: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input placeholder="Cell" value={editData.cell} onChange={(e) => setEditData({ ...editData, cell: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><input placeholder="Village" value={editData.village} onChange={(e) => setEditData({ ...editData, village: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><select value={editData.gender} onChange={(e) => setEditData({ ...editData, gender: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm"><option value="">Gender</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select><select value={editData.status} onChange={(e) => setEditData({ ...editData, status: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm"><option value="active">Active</option><option value="pending">Pending</option><option value="inactive">Inactive</option></select><select value={editData.maritalStatus} onChange={(e) => setEditData({ ...editData, maritalStatus: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm"><option value="">Marital status</option><option value="single">Single</option><option value="married">Married</option><option value="divorced">Divorced</option><option value="widowed">Widowed</option></select><select value={editData.membershipType} onChange={(e) => setEditData({ ...editData, membershipType: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm"><option value="">Membership type</option><option value="permanent">Permanent</option><option value="temporary">Non-permanent</option><option value="partner">Partner</option></select><input placeholder="Occupation" value={editData.occupation} onChange={(e) => setEditData({ ...editData, occupation: e.target.value })} className="rounded-lg border border-slate-200 p-2.5 text-sm" /><textarea placeholder="Skills" value={editData.skills} onChange={(e) => setEditData({ ...editData, skills: e.target.value })} className="min-h-20 rounded-lg border border-slate-200 p-2.5 text-sm" /></div><div className="flex justify-end gap-2 border-t p-3"><button onClick={() => setEditUser(null)} className="rounded-lg bg-slate-100 px-4 py-2 text-sm">Cancel</button><button onClick={() => void saveEdit()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white">Save Changes</button></div></div></div> : null}
    </div>
  );
}
