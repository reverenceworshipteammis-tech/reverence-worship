"use client";

import { useMemo, useState } from "react";
import { CalendarDays, UserCheck, CheckCircle2, Edit3, LoaderCircle, Plus, Search, Trash2, X, XCircle } from "lucide-react";
import { kigaliDateKey } from "@/lib/calendar-date";
import type { MobilePermissionCapabilities } from "@/lib/mobile-access";

export type PermissionMemberOption = {
  id: number;
  name: string;
  email: string;
};

export type PermissionRequestItem = {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  type: string;
  start_date: string;
  end_date: string;
  start_date_label?: string;
  end_date_label?: string;
  day_count: number;
  reason: string;
  status: string;
  approved_by_name: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_at: string;
};

type Props = {
  currentUserId: number;
  permissions: MobilePermissionCapabilities;
  users: PermissionMemberOption[];
  items: PermissionRequestItem[];
  busy: boolean;
  onSave: (
    data: { user_id?: number; type: string; start_date: string; end_date: string; reason: string },
    id?: number,
  ) => Promise<boolean>;
  onApprove: (id: number) => Promise<void>;
  onReject: (id: number, reason: string) => Promise<boolean>;
  onDelete: (id: number) => Promise<void>;
};

export function MobilePermissionView({
  currentUserId,
  permissions,
  users,
  items,
  busy,
  onSave,
  onApprove,
  onReject,
  onDelete,
}: Props) {
  const [scope, setScope] = useState<"all" | "mine">(permissions.view_all ? "all" : "mine");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PermissionRequestItem | null>(null);
  const [selectedUser, setSelectedUser] = useState<PermissionMemberOption | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [type, setType] = useState("General");
  const [startDate, setStartDate] = useState(() => kigaliDateKey());
  const [endDate, setEndDate] = useState(() => kigaliDateKey());
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");

  const [rejectingItem, setRejectingItem] = useState<PermissionRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const scopedItems = useMemo(() => {
    if (!permissions.view_all || scope === "mine") {
      return items.filter((item) => item.user_id === currentUserId);
    }
    return items;
  }, [items, permissions.view_all, scope, currentUserId]);

  const counts = useMemo(() => ({
    all: scopedItems.length,
    pending: scopedItems.filter((item) => item.status === "pending").length,
    approved: scopedItems.filter((item) => item.status === "approved").length,
    rejected: scopedItems.filter((item) => item.status === "rejected").length,
  }), [scopedItems]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scopedItems.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!query) return true;
      return (
        item.user_name.toLowerCase().includes(query)
        || item.user_email.toLowerCase().includes(query)
        || item.type.toLowerCase().includes(query)
        || item.reason.toLowerCase().includes(query)
      );
    });
  }, [scopedItems, statusFilter, search]);

  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paginatedItems = filteredItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    if (query.length < 2) return [];
    return users.filter((user) => user.name.toLowerCase().includes(query));
  }, [users, userSearch]);

  if (!permissions.view_own && !permissions.view_all) {
    return (
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
        Permission requests are unavailable for this account.
      </p>
    );
  }

  function openNewForm() {
    setFormError("");
    setEditingItem(null);
    setSelectedUser(null);
    setUserSearch("");
    setType("General");
    setStartDate(kigaliDateKey());
    setEndDate(kigaliDateKey());
    setReason("");
    setFormOpen(true);
  }

  function openEditForm(item: PermissionRequestItem) {
    setFormError("");
    setEditingItem(item);
    if (permissions.approve) {
      const matchedUser = users.find((user) => user.id === item.user_id) ?? {
        id: item.user_id,
        name: item.user_name,
        email: item.user_email,
      };
      setSelectedUser(matchedUser);
      setUserSearch(matchedUser.name);
    } else {
      setSelectedUser(null);
      setUserSearch("");
    }
    setType(item.type);
    setStartDate(item.start_date);
    setEndDate(item.end_date);
    setReason(item.reason);
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (permissions.approve && !selectedUser) {
      setFormError("User, dates, and reason are required.");
      return;
    }
    if (!startDate || !endDate || !reason.trim()) {
      setFormError("User, dates, and reason are required.");
      return;
    }
    if (endDate < startDate) {
      setFormError("The end date cannot be before the start date.");
      return;
    }
    setFormError("");
    const ok = await onSave(
      {
        ...(permissions.approve && selectedUser ? { user_id: selectedUser.id } : {}),
        type,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      },
      editingItem?.id,
    );
    if (ok) {
      setEditingItem(null);
      setReason("");
      setFormOpen(false);
    }
  }

  async function handleRejectSubmit(id: number) {
    if (!rejectReason.trim()) return;
    const ok = await onReject(id, rejectReason.trim());
    if (ok) {
      setRejectingItem(null);
      setRejectReason("");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {permissions.view_all ? (
          <div role="group" aria-label="Whose requests" className="flex rounded-xl bg-slate-200/70 p-1">
            {(["all", "mine"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => { setScope(value); setPage(1); }}
                className={`rounded-lg px-3 text-xs font-bold min-[375px]:px-4 ${scope === value ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"}`}
              >
                {value === "all" ? "Team" : "Mine"}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-xs font-bold uppercase tracking-wide text-slate-900">My Requests</span>
        )}

        {permissions.create ? (
          <button
            type="button"
            onClick={() => (formOpen ? setFormOpen(false) : openNewForm())}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-500"
          >
            {formOpen ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
            {formOpen ? "Close" : "New request"}
          </button>
        ) : null}
      </div>

      {formOpen && permissions.create ? (
        <form onSubmit={handleSubmit} className="grid gap-3 rounded-2xl border border-blue-100 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <b className="text-sm text-slate-900">
              {editingItem ? "Edit Permission Request" : "New Permission Request"}
            </b>
            {editingItem ? (
              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setReason("");
                  setFormOpen(false);
                }}
                className="text-xs font-bold text-blue-700"
              >
                Cancel
              </button>
            ) : null}
          </div>

          {permissions.approve ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">User *</label>
              <div className="relative">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={userSearch}
                    onChange={(event) => {
                      setUserSearch(event.target.value);
                      setSelectedUser(null);
                    }}
                    placeholder="Search by name..."
                    className={`h-10 w-full rounded-xl border bg-white py-2 pl-9 pr-10 text-sm outline-none focus:border-blue-500 ${
                      !selectedUser && userSearch.length > 0 && userSearch.length < 2
                        ? "border-red-300"
                        : "border-slate-200"
                    }`}
                    autoComplete="off"
                  />
                  {selectedUser ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUser(null);
                        setUserSearch("");
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      aria-label="Clear user"
                    >
                      <XCircle className="size-4" />
                    </button>
                  ) : null}
                </div>

                {userSearch.trim().length >= 2 && !selectedUser ? (
                  <div className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                    {filteredUsers.length ? (
                      filteredUsers.map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          onClick={() => {
                            setSelectedUser(user);
                            setUserSearch(user.name);
                          }}
                          className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left transition last:border-0 hover:bg-blue-50"
                        >
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                            {user.name.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">
                            {user.name}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="px-3 py-4 text-center text-xs text-slate-500">
                        No users found
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Type at least 2 characters to search</p>
            </div>
          ) : null}

          <input type="hidden" value={type} readOnly />

          <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-3">
            <label className="grid gap-1 text-xs font-semibold text-slate-700">
              Start Date *
              <input
                required
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold text-slate-700">
              End Date *
              <input
                required
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm"
              />
            </label>
          </div>

          <label className="grid gap-1 text-xs font-semibold text-slate-700">
            Reason *
            <textarea
              required
              minLength={1}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Provide detailed reason for the request..."
              className="min-h-24 rounded-xl border border-slate-200 bg-white p-3 text-sm"
            />
          </label>

          {formError ? (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{formError}</p>
          ) : null}

          <button
            disabled={busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {busy ? "Saving…" : editingItem ? "Update request" : "Submit Request"}
          </button>
        </form>
      ) : null}

      <div role="group" aria-label="Request status" className="grid grid-cols-4 rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
        {(["all", "pending", "approved", "rejected"] as const).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={statusFilter === status}
            onClick={() => { setStatusFilter(status); setPage(1); }}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-2 text-[10px] font-semibold capitalize min-[375px]:text-[11px] ${
              statusFilter === status ? "bg-blue-50 text-blue-800 ring-1 ring-inset ring-blue-100" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <span className={`text-lg font-bold leading-5 tabular-nums ${
              status === "pending" ? "text-amber-700" : status === "approved" ? "text-emerald-700" : status === "rejected" ? "text-rose-700" : "text-blue-700"
            }`}>{counts[status]}</span>
            {status}
          </button>
        ))}
      </div>

      {permissions.view_all || scopedItems.length > 3 ? (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Search requests"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={permissions.view_all ? "Search name, type or reason" : "Search requests…"}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-xs outline-none focus:border-blue-400"
          />
        </div>
      ) : null}

      <div className="grid gap-3">
        {paginatedItems.map((item) => {
          const canEditItem =
            permissions.create
            && item.status === "pending"
            && (permissions.approve || item.user_id === currentUserId);
          const canDecideItem = permissions.approve && item.status === "pending";
          const isRejecting = rejectingItem?.id === item.id;
          const canDeleteItem = permissions.delete && item.status === "pending";
          const isConfirmingDelete = canDeleteItem && confirmDeleteId === item.id;

          return (
            <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_2px_6px_rgba(15,40,85,0.04)]">
              <div className={permissions.view_all ? "grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1" : "flex items-center gap-2"}>
                {permissions.view_all ? (
                  <span aria-hidden="true" className="row-span-2 grid size-9 self-start place-items-center rounded-full bg-blue-50 text-xs font-bold uppercase text-blue-700">
                    {item.user_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}
                  </span>
                ) : null}
                {permissions.view_all ? <h3 className="min-w-0 text-sm font-bold leading-5 text-blue-950">{item.user_name}</h3> : null}
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold capitalize min-[375px]:text-[11px] ${
                  item.status === "approved" ? "bg-emerald-50 text-emerald-800"
                    : item.status === "rejected" ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-800"
                }`}>
                  <span className="size-1.5 rounded-full bg-current" />
                  {item.status}
                </span>
                <div className="col-span-2 flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium text-slate-600 min-[375px]:text-xs max-w-full">
                  <span>
                    <CalendarDays className="mr-1 inline size-3.5 text-blue-600" />
                    {item.start_date_label || item.start_date}
                    {item.start_date !== item.end_date ? " – " + (item.end_date_label || item.end_date) : ""}
                  </span>
                  <span className="whitespace-nowrap border-l border-slate-200 pl-1.5">{item.day_count} {item.day_count === 1 ? "day" : "days"}</span>
                </div>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{item.reason}</p>

              {item.status !== "pending" && (item.approved_by_name || item.status === "rejected") ? (
                <footer className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                  {item.approved_by_name ? (
                    <p className="flex items-center gap-1.5">
                      <UserCheck className="size-4 shrink-0" />
                      <span>{item.status === "approved" ? "Approved" : "Rejected"} by <b className="font-semibold text-slate-700">{item.approved_by_name}</b></span>
                    </p>
                  ) : null}
                  {item.status === "rejected" ? (
                    <p className="rounded-lg bg-rose-50 px-3 py-2 leading-5 text-rose-800">
                      {item.rejection_reason || "No rejection reason recorded"}
                    </p>
                  ) : null}
                </footer>
              ) : null}

              {isRejecting ? (
                <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                  <label className="block text-xs font-semibold text-rose-900">
                    Explain why {item.user_name}&apos;s request is being rejected (visible to member)
                    <textarea
                      value={rejectReason}
                      onChange={(event) => setRejectReason(event.target.value)}
                      placeholder="Explain why this request is rejected…"
                      className="mt-1 min-h-16 w-full rounded-lg border border-rose-200 bg-white p-2 text-xs text-slate-800 outline-none"
                    />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRejectingItem(null);
                        setRejectReason("");
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy || !rejectReason.trim()}
                      onClick={() => void handleRejectSubmit(item.id)}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      Confirm reject
                    </button>
                  </div>
                </div>
              ) : null}

              {isConfirmingDelete ? (
                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
                  <span className="text-xs font-semibold text-rose-800">Delete this request?</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-600"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        await onDelete(item.id);
                        setConfirmDeleteId(null);
                      }}
                      className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : null}

              {(canDecideItem || canEditItem || canDeleteItem) && !isRejecting && !isConfirmingDelete ? (
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5 [&>button]:justify-center">
                  {canDecideItem ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onApprove(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRejectingItem(item);
                          setRejectReason("");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <XCircle className="size-3.5" />
                        Reject
                      </button>
                    </>
                  ) : null}

                  {canEditItem ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditForm(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                    >
                      <Edit3 className="size-3.5" />
                      Edit
                    </button>
                  ) : null}

                  {canDeleteItem ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" />
                      Delete
                    </button>
                  ) : null}
                </div>
              ) : null}
            </article>
          );
        })}

        {!filteredItems.length ? (
          <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
            No permission requests match this filter.
          </p>
        ) : null}
      </div>

      {filteredItems.length > pageSize ? (
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs font-medium text-slate-500">
            Page {currentPage} of {pageCount}
          </span>
          <button
            type="button"
            disabled={currentPage === pageCount}
            onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      ) : null}
    </div>
  );
}
