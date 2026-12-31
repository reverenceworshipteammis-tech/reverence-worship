"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Clock3, Send, CalendarDays, UserCheck, CheckCircle2, Edit3, LoaderCircle, Plus, Search, Trash2, X, XCircle } from "lucide-react";
import { addCalendarDays, kigaliDateKey } from "@/lib/calendar-date";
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
  ) => Promise<string | undefined>;
  onApprove: (id: number) => Promise<void>;
  onReject: (id: number, reason: string) => Promise<boolean>;
  onDelete: (id: number) => Promise<void>;
};

const dateHints = { Today: "Uyu munsi", Tomorrow: "Ejo", Custom: "Hitamo ikindi gihe" };

function friendlyDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(value));
}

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
  // Permissions may load after mount. scopedItems restricts access until view_all is granted.
  const [scope, setScope] = useState<"all" | "mine">("all");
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
  const [preset, setPreset] = useState<"Today" | "Tomorrow" | "Custom">("Today");
  const [success, setSuccess] = useState<{ en: string; rw: string } | null>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const duration = startDate && endDate && endDate >= startDate
    ? (Date.parse(endDate) - Date.parse(startDate)) / 86400000 + 1 : 0;
  const canSave = duration > 0 && reason.trim() && reason.length <= 2000 && (!permissions.approve || selectedUser);

  useLayoutEffect(() => {
    const dialog = sheet.current;
    if (!formOpen || !dialog) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, [formOpen, permissions.create]);

  function selectPreset(value: typeof preset) {
    setPreset(value);
    setFormError("");
    if (value === "Custom") return;
    const date = addCalendarDays(kigaliDateKey(), value === "Tomorrow" ? 1 : 0);
    setStartDate(date);
    setEndDate(date);
  }

  const reasonRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const field = reasonRef.current;
    if (!field || CSS.supports("field-sizing", "content")) return;
    function resize() {
      if (!field) return;
      field.style.height = "auto";
      const borders = field.offsetHeight - field.clientHeight;
      field.style.height = `${field.scrollHeight + borders}px`;
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [formOpen, reason]);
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
    setSuccess(null);
    selectPreset("Today");
    setReason("");
    setFormOpen(true);
  }

  function openEditForm(item: PermissionRequestItem) {
    setFormError("");
    setSuccess(null);
    setPreset("Custom");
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
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || busy) return;
    setFormError("");
    const error = await onSave(
      {
        ...(permissions.approve && selectedUser ? { user_id: selectedUser.id } : {}),
        type,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      },
      editingItem?.id,
    );
    if (error) {
      setFormError(error);
      return;
    }
    setSuccess(editingItem
      ? { en: "Request updated.", rw: "Impinduka zabitswe." }
      : { en: "Request submitted for review.", rw: "Ubusabe bwawe bwoherejwe." });
    if (permissions.view_all && selectedUser && selectedUser.id !== currentUserId) setScope("all");
    setSearch("");
    setStatusFilter("all");
    setPage(1);
    setEditingItem(null);
    setReason("");
    setFormOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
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
          <span className="text-base font-bold text-blue-950">My requests</span>
        )}

        {permissions.create ? (
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-500"
          >
            <Plus className="size-4" />
            <span>New request<small lang="rw" className="block text-[11px] font-medium text-blue-50">Saba uruhushya</small></span>
          </button>
        ) : null}
      </div>

      {success && (
        <div role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 text-sm text-emerald-800">
          <CheckCircle2 className="size-5 shrink-0" />
          <span className="py-2">{success.en}<small lang="rw" className="block text-xs">{success.rw}</small></span>
          <button aria-label="Dismiss confirmation" className="ml-auto grid size-11 place-items-center" onClick={() => setSuccess(null)}><X className="size-4" /></button>
        </div>
      )}

      {formOpen && permissions.create ? (
        <dialog ref={sheet} aria-labelledby="request-title"
          onCancel={(event) => { event.preventDefault(); if (!busy) setFormOpen(false); }}
          className="permission-sheet fixed inset-x-0 top-auto bottom-0 mx-auto mb-0 max-h-[95dvh] w-full max-w-md overflow-hidden rounded-t-[28px] bg-white text-slate-900 shadow-2xl backdrop:bg-blue-950/40 backdrop:backdrop-blur-[2px]">
          <form onSubmit={handleSubmit} className="flex max-h-[95dvh] flex-col">
            <header className="shrink-0 border-b border-slate-100 bg-linear-to-r from-blue-50 to-white px-5 pt-3 pb-2">
              <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-slate-300" />
              <div className="flex items-center justify-between gap-2">
                <h2 id="request-title" className="text-lg font-bold tracking-tight text-blue-950">
                  {editingItem ? "Edit permission request" : "New permission request"}
                  <small lang="rw" className="block text-xs font-medium tracking-normal text-slate-600">
                    {editingItem ? "Hindura ubusabe" : "Gusaba uruhushya"}
                  </small>
                </h2>
                <button type="button" disabled={busy} aria-label="Close request form" onClick={() => setFormOpen(false)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-slate-100">
                  <X className="size-5" />
                </button>
              </div>
            </header>
            <div inert={busy} className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
              {permissions.approve ? (
                <div>
                  <label htmlFor="request-member" className="mb-1 block text-xs font-semibold text-slate-700">Member * <small lang="rw" className="ml-1 text-[11px] font-medium text-slate-600">Umunyamuryango</small></label>
                  <div className="relative">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="request-member"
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
                      <div className="mt-1 max-h-40 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                        {filteredUsers.length ? (
                          filteredUsers.map((user) => (
                            <button
                              key={user.id}
                              aria-label={user.name}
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
                  {!selectedUser && <p className="mt-1 text-xs text-slate-500">Type at least 2 characters to search</p>}
                </div>
              ) : null}

              <div>
                <div role="group" aria-label="Absence dates" className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
                  {(["Today", "Tomorrow", "Custom"] as const).map((value) => (
                    <button key={value} type="button" aria-pressed={preset === value} onClick={() => selectPreset(value)}
                      className="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-bold text-slate-700 aria-pressed:bg-blue-700 aria-pressed:text-white aria-pressed:shadow-sm">
                      <span>{value}</span>
                      <small lang="rw" className="text-[11px] font-medium leading-4">{dateHints[value]}</small>
                    </button>
                  ))}
                </div>
              </div>
              {preset === "Custom" && (
                <div className="grid gap-3 min-[375px]:grid-cols-2">
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-700">
                    <span>Start date / <small lang="rw" className="text-[11px] font-medium text-slate-600">Guhera ryari?</small></span>
                    <input type="date" required value={startDate} onChange={(event) => {
                      const date = event.target.value;
                      setStartDate(date);
                      if (date && (!endDate || endDate < date || startDate === endDate)) setEndDate(date);
                    }} className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2" />
                  </label>
                  <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-700">
                    <span>End date / <small lang="rw" className="text-[11px] font-medium text-slate-600">Kugera ryari?</small></span>
                    <input type="date" required min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2" />
                  </label>
                </div>
              )}
              <div aria-live="polite" className="flex items-center gap-2 rounded-2xl border border-blue-100 bg-blue-50/70 px-3 py-3 text-xs text-blue-950">
                <CalendarDays className="size-4 shrink-0 text-blue-700" />
                {duration ? (
                  <>
                    <span className="font-medium">{friendlyDate(startDate)}{duration > 1 && " – " + friendlyDate(endDate)}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-1 font-bold text-blue-700">
                      <Clock3 className="size-3.5" />
                      <span className="text-center">
                        <span>{duration} {duration === 1 ? "day" : "days"}</span>
                        <small lang="rw" className="block text-[11px] font-medium">{duration === 1 ? "Umunsi 1" : `Iminsi ${duration}`}</small>
                      </span>
                    </span>
                  </>
                ) : (
                  <span>{startDate && endDate ? "End date cannot be before start date." : "Choose both dates."}
                    <small lang="rw" className="block text-[11px]">{startDate && endDate
                      ? "Itariki yo kurangiza ntishobora kubanziriza iyo gutangira."
                      : "Hitamo amatariki yombi."}</small>
                  </span>
                )}
              </div>
              <label className="grid gap-2 text-sm font-semibold text-blue-950">
                <span>Reason for absence / <span lang="rw">Impamvu *</span></span>
                <textarea required maxLength={2000} ref={reasonRef} value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Explain the reason for the absence…"
                  className="min-h-24 w-full resize-none overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 font-normal leading-6 text-slate-800 outline-none field-sizing-content focus:border-blue-400 focus:ring-2 focus:ring-blue-100" />
              </label>
            </div>
            <footer className="shrink-0 border-t border-slate-100 bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {formError && <p role="alert" className="mb-2 text-sm text-rose-700">{formError}</p>}
              <button type="submit" disabled={busy || !canSave}
                className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-blue-700 text-sm font-bold text-white disabled:bg-slate-200 disabled:text-slate-600">
                {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                <span>{busy ? "Saving…" : "Submit request"}
                  <small lang="rw" className="block text-xs font-medium">{busy ? "Tegereza…" : "Ohereza"}</small>
                </span>
              </button>
              <button type="button" disabled={busy} onClick={() => setFormOpen(false)} className="mt-1 w-full text-sm font-semibold text-slate-600">
                Cancel <small lang="rw" className="ml-1 border-l border-slate-300 pl-2 text-xs font-medium">Reka</small>
              </button>
            </footer>
          </form>
        </dialog>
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
          const actionCount =
            (canDecideItem ? 2 : 0)
            + (canEditItem ? 1 : 0)
            + (canDeleteItem ? 1 : 0);

          return (
            <article key={item.id} className={`rounded-2xl border bg-white p-3.5 shadow-[0_2px_6px_rgba(15,40,85,0.04)] ${
              item.status === "pending" ? "border-amber-200" : "border-slate-200"
            }`}>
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
                <div className={`mt-3 grid gap-2 border-t border-slate-100 pt-2.5 [&>button]:justify-center ${
                  actionCount === 1 ? "grid-cols-1" : "grid-cols-2"
                }`}>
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
