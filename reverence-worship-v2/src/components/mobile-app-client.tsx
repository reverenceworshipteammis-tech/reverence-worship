"use client";

import { useEffect, useState } from "react";
import { Bell, BookOpen, CalendarDays, ChevronRight, Church, ClipboardList, Download, FileText, HandCoins, HandHeart, Heart, Home, LoaderCircle, LogOut, Menu, MessageCircle, Music, Search, Send, Sparkles, UserRound, Users, X } from "lucide-react";

const tokenKey = "reverence_mobile_access_token";

type MobileUser = { id: number; name: string; email: string; roles?: { name: string; label: string }[] };
type Notice = { id: number; title: string; message: string; read: boolean; created_at: string };
type Post = { id: number; body: string; author_id: number | null; author: string; created_at: string; reactions: number; comments: number };
type Form = { id: number; title: string; description: string | null; submitted_at: string | null };
type HomeContent = { events: { id: number; title: string; description: string; type: string; starts_at: string }[]; videos: { id: number; title: string; url: string }[] };
type Tab = "home" | "bible" | "community" | "discover" | "permission" | "profile";
type PermissionRequest = { id: number; type: string; start_date: string; end_date: string; reason: string; status: string; rejection_reason: string | null; created_at: string };

function messageFrom(value: unknown, fallback: string) {
  return typeof value === "object" && value && "message" in value && typeof value.message === "string" ? value.message : fallback;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

function vapidKey(value: string) {
  const padded = `${value}${"=".repeat((4 - (value.length % 4)) % 4)}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(padded);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function MobileAppClient() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [loading, setLoading] = useState(true);
  const [loginBusy, setLoginBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [deferredPrompt, setDeferredPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);
  const [home, setHome] = useState<HomeContent | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [forms, setForms] = useState<Form[]>([]);
  const [communityText, setCommunityText] = useState("");
  const [communityBusy, setCommunityBusy] = useState(false);
  const [permissions, setPermissions] = useState<PermissionRequest[]>([]);
  const [permissionAllowed, setPermissionAllowed] = useState(true);
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pushStatus, setPushStatus] = useState<"idle" | "enabled" | "unsupported" | "unavailable">("idle");
  const [pushBusy, setPushBusy] = useState(false);

  const request = async (path: string, options: RequestInit = {}) => {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
    if (response.status === 401 || response.status === 403) {
      window.localStorage.removeItem(tokenKey);
      setToken(null);
      setUser(null);
      throw new Error("Your sign-in has ended. Please sign in again.");
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(messageFrom(payload, "Something went wrong. Please try again."));
    return payload;
  };

  useEffect(() => {
    const savedToken = window.localStorage.getItem(tokenKey);
    if (!savedToken) { setLoading(false); return; }
    setToken(savedToken);
    fetch("/api/mobile/auth/me", { headers: { Authorization: `Bearer ${savedToken}` } })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error();
        setUser(payload.user);
      })
      .catch(() => window.localStorage.removeItem(tokenKey))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setDeferredPrompt(event as unknown as { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => undefined);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    request("/api/mobile/home").then(setHome).catch(() => undefined);
    request("/api/mobile/member?feature=notifications&limit=8").then((data) => setNotices(data.items ?? [])).catch(() => undefined);
    request("/api/mobile/community?limit=20").then((data) => setPosts(data.items ?? [])).catch(() => undefined);
    request("/api/mobile/forms?limit=20").then((data) => setForms(data.items ?? [])).catch(() => undefined);
    request("/api/mobile/permissions").then((data) => { setPermissions(data.items ?? []); setPermissionAllowed(data.allowed !== false); }).catch(() => undefined);
    if (!("PushManager" in window) || !("serviceWorker" in navigator)) { setPushStatus("unsupported"); return; }
    navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription()).then((subscription) => {
      if (subscription) setPushStatus("enabled");
    }).catch(() => undefined);
  // Loading happens once after a valid mobile session is restored.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id]);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoginBusy(true); setError("");
    try {
      const response = await fetch("/api/mobile/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(messageFrom(payload, "Unable to sign in."));
      window.localStorage.setItem(tokenKey, payload.access_token);
      setToken(payload.access_token); setUser(payload.user); setPassword("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to sign in."); }
    finally { setLoginBusy(false); }
  }

  async function sendPost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!communityText.trim()) return;
    setCommunityBusy(true); setError("");
    try {
      const data = await request("/api/mobile/community", { method: "POST", body: JSON.stringify({ body: communityText.trim() }) });
      setPosts((current) => [data.item, ...current]); setCommunityText("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to send message."); }
    finally { setCommunityBusy(false); }
  }

  async function submitPermission(data: { type: string; start_date: string; end_date: string; reason: string }) {
    setPermissionBusy(true); setError("");
    try { const result = await request("/api/mobile/permissions", { method: "POST", body: JSON.stringify(data) }); setPermissions((current) => [result.item, ...current]); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to submit your request."); }
    finally { setPermissionBusy(false); }
  }

  async function install() {
    if (deferredPrompt) { await deferredPrompt.prompt(); setDeferredPrompt(null); return; }
    setError("On iPhone: tap Share, then Add to Home Screen. On Android: use your browser menu and choose Install app.");
  }

  function signOut() { window.localStorage.removeItem(tokenKey); setToken(null); setUser(null); setTab("home"); }

  async function enablePush() {
    setPushBusy(true); setError("");
    try {
      if (!("PushManager" in window) || !("serviceWorker" in navigator)) throw new Error("Notifications are not supported by this browser. On iPhone, install the app to the Home Screen first.");
      const config = await request("/api/mobile/web-push");
      if (!config.enabled || !config.public_key) { setPushStatus("unavailable"); throw new Error("Notifications are not configured yet. Please ask an administrator to add the VAPID keys in Vercel."); }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Notifications were not allowed. You can enable them later in your device settings.");
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey(config.public_key) });
      await request("/api/mobile/web-push", { method: "POST", body: JSON.stringify(subscription) });
      setPushStatus("enabled");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to enable notifications."); }
    finally { setPushBusy(false); }
  }

  if (loading) return <main className="grid min-h-dvh place-items-center bg-slate-950 text-white"><LoaderCircle className="size-7 animate-spin" /></main>;

  if (!user) return (
    <main className="grid min-h-dvh place-items-center bg-[radial-gradient(circle_at_top,#2563eb,transparent_45%),linear-gradient(155deg,#0f172a,#020617)] px-5 py-10 text-white">
      <section className="w-full max-w-sm rounded-[2rem] border border-white/15 bg-slate-950/65 p-7 shadow-2xl backdrop-blur">
        <div className="grid size-14 place-items-center rounded-2xl bg-blue-600 shadow-lg"><Church className="size-7" /></div>
        <p className="mt-7 text-xs font-bold uppercase tracking-[0.2em] text-blue-300">Reverence Worship Team</p>
        <h1 className="mt-2 font-serif text-4xl font-bold">Welcome</h1>
        <p className="mt-3 leading-6 text-slate-300">Sign in once to use your personal member app. You will stay signed in on this device.</p>
        <form className="mt-7 grid gap-4" onSubmit={signIn}>
          <label className="grid gap-1.5 text-sm font-medium">Email<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" required className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-white outline-none placeholder:text-slate-400 focus:border-blue-400" /></label>
          <label className="grid gap-1.5 text-sm font-medium">Password<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete="current-password" required className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-white outline-none focus:border-blue-400" /></label>
          {error ? <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-sm text-rose-200">{error}</p> : null}
          <button disabled={loginBusy} className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-bold transition hover:bg-blue-500 disabled:opacity-60">{loginBusy ? <LoaderCircle className="size-5 animate-spin" /> : null}Sign in</button>
        </form>
        <button onClick={install} className="mt-5 flex w-full items-center justify-center gap-2 text-sm font-semibold text-blue-200"><Download className="size-4" />Install this app</button>
      </section>
    </main>
  );

  const unread = notices.filter((notice) => !notice.read).length;
  return (
    <main className="min-h-dvh bg-slate-100 text-slate-900">
      <div className="mx-auto min-h-dvh max-w-md bg-white pb-24 shadow-2xl shadow-slate-950/10">
        {tab !== "home" ? <header className="border-b border-slate-100 bg-white px-5 py-5"><h1 className="text-[22px] font-bold">{tab === "bible" ? "Bible" : tab === "community" ? "Chats" : tab === "permission" ? "Permission request" : tab[0].toUpperCase() + tab.slice(1)}</h1><p className="mt-1 text-[11px] text-slate-500">{tab === "bible" ? "Read, reflect, and grow in the Word." : tab === "community" ? "Talk with the Reverence family." : tab === "discover" ? "Find your next step in the community." : tab === "permission" ? "Send and track your absence request." : "Your Reverence account and preferences."}</p></header> : null}
        <section className={tab === "home" ? "" : "px-5 py-5"}>
          {error ? <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</p> : null}
          {tab === "home" ? <HomeView user={user} home={home} notices={notices} onMenu={() => setMenuOpen(true)} onCommunity={() => setTab("community")} onBible={() => setTab("bible")} onPermission={() => setTab("permission")} onDiscover={() => setTab("discover")} /> : null}
          {tab === "bible" ? <BibleView /> : null}
          {tab === "community" ? <CommunityView userId={user.id} posts={posts} text={communityText} busy={communityBusy} onText={setCommunityText} onSubmit={sendPost} /> : null}
          {tab === "discover" ? <DiscoverView forms={forms} /> : null}
          {tab === "permission" ? <PermissionView allowed={permissionAllowed} items={permissions} busy={permissionBusy} onSubmit={submitPermission} /> : null}
          {tab === "profile" ? <ProfileView user={user} notices={notices} pushStatus={pushStatus} pushBusy={pushBusy} onEnablePush={enablePush} onInstall={install} onSignOut={signOut} /> : null}
        </section>
        <nav className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md justify-around border-t border-slate-200 bg-white px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
          <NavButton active={tab === "home"} onClick={() => setTab("home")} icon={<Home />} label="Home" /><NavButton active={tab === "bible"} onClick={() => setTab("bible")} icon={<BookOpen />} label="Bible" /><NavButton active={tab === "community"} onClick={() => setTab("community")} icon={<MessageCircle />} label="Chats" /><NavButton active={tab === "discover"} onClick={() => setTab("discover")} icon={<Sparkles />} label="Discover" /><NavButton active={tab === "profile"} onClick={() => setTab("profile")} icon={<UserRound />} label="Profile" />
        </nav>
        {menuOpen ? <MobileMenu user={user} onClose={() => setMenuOpen(false)} onNavigate={(nextTab) => { setTab(nextTab); setMenuOpen(false); }} onSignOut={signOut} /> : null}
      </div>
    </main>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) { return <button onClick={onClick} className={`grid min-w-16 place-items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-semibold ${active ? "text-blue-600" : "text-slate-400"}`}>{icon}<span>{label}</span></button>; }
function HomeView({ user, home, notices, onMenu, onCommunity, onBible, onPermission, onDiscover }: { user: MobileUser; home: HomeContent | null; notices: Notice[]; onMenu: () => void; onCommunity: () => void; onBible: () => void; onPermission: () => void; onDiscover: () => void }) {
  return <article className="min-h-full bg-[#f3f6ff] pb-6">
    <header className="h-[117px] rounded-b-[28px] bg-[linear-gradient(105deg,#052e80d9,#0a61c3ba),url('/uploads/landing/1783755893911-b844c185-1e49-4933-b081-46539e658cae-cgoerqtlcynywc93sxd0.jpg')] bg-cover bg-center px-[18px] pt-4 text-white">
      <div className="flex items-center gap-3"><button onClick={onMenu} className="text-white" aria-label="Open menu"><Menu className="size-6" /></button><img src="/reverence-landingpage.png" alt="Reverence Worship Team" className="h-12 w-36 object-contain object-left" /><button onClick={onDiscover} className="relative ml-auto text-white" aria-label="Notifications"><Bell className="size-5" />{notices.filter((notice) => !notice.read).length ? <i className="absolute -right-2 -top-2 grid size-3 place-items-center rounded-full bg-rose-500 text-[7px] not-italic">{Math.min(notices.filter((notice) => !notice.read).length, 9)}</i> : null}</button><button onClick={onDiscover} className="grid size-8 place-items-center rounded-full border-2 border-white/60 bg-amber-200 text-[10px] font-bold text-amber-900">{user.name.slice(0, 2).toUpperCase()}</button></div>
    </header>
    <main className="-mt-4 px-[13px]">
      <RollingNotification notices={notices} onOpen={onDiscover} />
      <section className="mt-3 rounded-[15px] bg-white p-3 shadow-lg shadow-blue-950/10"><div className="flex items-center justify-between"><h2 className="text-[13px] font-bold"><span className="mr-1 text-blue-600">◫</span>My Performance</h2><button className="inline-flex items-center gap-0.5 rounded-lg bg-blue-50 px-2 py-1 text-[9px] font-bold text-blue-800">View details <ChevronRight className="size-3" /></button></div><div className="mt-3 grid grid-cols-4">{[["92%","Attendance","border-blue-200 text-blue-700"],["88%","Participation","border-emerald-200 text-emerald-700"],["85%","Discipline","border-violet-200 text-violet-700"],["90%","Contribution","border-amber-200 text-amber-700"]].map(([value,label,style]) => <button key={label} className="grid place-items-center border-r border-slate-100 last:border-0"><span className={`grid size-11 place-items-center rounded-full border-[5px] text-[10px] font-extrabold ${style}`}>{value}</span><b className="mt-1 text-[8px] text-slate-700">{label}</b><small className="text-[8px] text-emerald-600">↑ 2%</small></button>)}</div></section>
      <section className="mt-3 rounded-2xl bg-white p-3 shadow-lg shadow-blue-950/10"><div className="flex items-center justify-between"><h2 className="text-[13px] font-bold"><span className="mr-1 text-blue-600">✦</span>Quick Actions</h2><button onClick={onDiscover} className="text-[10px] font-bold text-blue-700">See More →</button></div><div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-4">{[{ icon:<FileText />, label:"Forms", click:onDiscover },{ icon:<Music />, label:"Music", click:onDiscover },{ icon:<ClipboardList />, label:"Permission", click:onPermission },{ icon:<HandCoins />, label:"Contribution", click:onDiscover },{ icon:<Bell />, label:"Announcements", click:onDiscover },{ icon:<BookOpen />, label:"Read Bible", click:onBible }].map((action) => <button key={action.label} onClick={action.click} className="grid place-items-center text-center"><span className="grid size-14 place-items-center rounded-2xl border border-slate-200 bg-white text-blue-900 shadow-sm">{action.icon}</span><b className="mt-1.5 text-[10px] font-semibold text-slate-700">{action.label}</b></button>)}</div></section>
    </main>
  </article>;
}
function RollingNotification({ notices, onOpen }: { notices: Notice[]; onOpen: () => void }) {
  const [index, setIndex] = useState(0);
  const items = notices.slice(0, 5);
  useEffect(() => { setIndex(0); }, [items.length]);
  useEffect(() => {
    if (items.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % items.length), 5000);
    return () => window.clearInterval(timer);
  }, [items.length]);
  const notice = items[index];
  if (!notice) return null;
  return <button onClick={onOpen} className="w-full rounded-[14px] border-l-[3px] border-amber-400 bg-white p-3 text-left shadow-lg shadow-blue-950/10"><span className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-amber-100 text-amber-600"><Bell className="size-4" /></span><span className="min-w-0 flex-1"><small className="block text-[8px] font-bold tracking-[.75px] text-amber-600">NOTIFICATION</small><b className="block text-xs text-blue-950">{notice.title}</b><em className="mt-1 block truncate text-[9px] not-italic text-slate-500">{notice.message}</em></span><ChevronRight className="size-4 text-blue-800" /></span>{items.length > 1 ? <span className="mt-2 flex justify-end gap-1">{items.map((item, itemIndex) => <i key={item.id} className={`block h-1.5 rounded-full ${itemIndex === index ? "w-3 bg-amber-400" : "w-1.5 bg-slate-200"}`} />)}</span> : null}</button>;
}
function MobileMenu({ user, onClose, onNavigate, onSignOut }: { user: MobileUser; onClose: () => void; onNavigate: (tab: Tab) => void; onSignOut: () => void }) {
  const entries: Array<{ label: string; icon: React.ReactNode; tab: Tab }> = [
    { label: "Home", icon: <Home />, tab: "home" },
    { label: "Bible", icon: <BookOpen />, tab: "bible" },
    { label: "Chats", icon: <MessageCircle />, tab: "community" },
    { label: "Discover", icon: <Sparkles />, tab: "discover" },
    { label: "Forms & commitments", icon: <ClipboardList />, tab: "discover" },
    { label: "Permission request", icon: <ClipboardList />, tab: "permission" },
    { label: "Notifications", icon: <Bell />, tab: "profile" },
    { label: "My profile", icon: <UserRound />, tab: "profile" },
  ];
  return <div className="fixed inset-0 z-50 mx-auto max-w-md bg-slate-950/40" onClick={onClose}><aside className="h-full w-[82%] max-w-[330px] bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="bg-gradient-to-br from-blue-950 to-blue-700 p-5 text-white"><div className="flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-[.16em] text-blue-200">Reverence</p><button onClick={onClose} aria-label="Close menu"><X className="size-5" /></button></div><div className="mt-5 flex items-center gap-3"><span className="grid size-11 place-items-center rounded-full bg-amber-200 text-sm font-bold text-amber-900">{user.name.slice(0, 2).toUpperCase()}</span><div><b>{user.name}</b><p className="mt-0.5 text-xs text-blue-100">Member account</p></div></div></div><nav className="p-3">{entries.map((entry) => <button key={entry.label} onClick={() => onNavigate(entry.tab)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-slate-700 hover:bg-blue-50"><span className="text-blue-700">{entry.icon}</span>{entry.label}<ChevronRight className="ml-auto size-4 text-slate-300" /></button>)}<div className="my-2 border-t border-slate-100" /><button onClick={onSignOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50"><LogOut className="size-5" />Sign out</button></nav></aside></div>;
}
function CommunityView({ userId, posts, text, busy, onText, onSubmit }: { userId: number; posts: Post[]; text: string; busy: boolean; onText: (value: string) => void; onSubmit: (event: React.FormEvent<HTMLFormElement>) => void }) { return <div className="pb-20"><p className="mb-5 text-[11px] text-slate-500">Messages are shared with the Reverence family.</p><div className="grid gap-3">{[...posts].reverse().map((post) => { const mine = post.author_id === userId; return <article key={post.id} className={`flex gap-2 ${mine ? "flex-row-reverse" : ""}`}><span className={`grid size-8 shrink-0 place-items-center rounded-full text-[10px] font-bold ${mine ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}>{post.author.slice(0, 2).toUpperCase()}</span><div className={`max-w-[78%] ${mine ? "items-end" : "items-start"}`}><p className={`mb-1 text-[10px] font-semibold ${mine ? "text-right text-blue-700" : "text-slate-600"}`}>{mine ? "You" : post.author}</p><div className={`rounded-2xl px-3 py-2.5 text-[12px] leading-5 shadow-sm ${mine ? "rounded-tr-sm bg-blue-600 text-white" : "rounded-tl-sm bg-slate-100 text-slate-700"}`}><p className="whitespace-pre-wrap">{post.body}</p></div><time className="mt-1 block text-[9px] text-slate-400">{new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit" }).format(new Date(post.created_at))}</time></div></article>; })}{!posts.length ? <p className="text-center text-sm text-slate-500">No messages yet. Start the conversation.</p> : null}</div><form onSubmit={onSubmit} className="fixed inset-x-0 bottom-[76px] z-10 mx-auto flex max-w-md gap-2 border-t border-slate-100 bg-white px-4 py-3"><input value={text} onChange={(event) => onText(event.target.value)} maxLength={4000} placeholder="Write a message…" className="min-w-0 flex-1 rounded-full bg-slate-100 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-200" /><button disabled={busy} className="grid size-10 place-items-center rounded-full bg-blue-600 text-white disabled:opacity-50" aria-label="Send message"><Send className="size-4" /></button></form></div>; }
function PermissionView({ allowed, items, busy, onSubmit }: { allowed: boolean; items: PermissionRequest[]; busy: boolean; onSubmit: (data: { type: string; start_date: string; end_date: string; reason: string }) => void }) { const [type, setType] = useState("General"); const [startDate, setStartDate] = useState(""); const [endDate, setEndDate] = useState(""); const [reason, setReason] = useState(""); function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); onSubmit({ type, start_date: startDate, end_date: endDate, reason }); setReason(""); } if (!allowed) return <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Permission requests are unavailable for this account.</p>; return <div><form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"><label className="grid gap-1 text-xs font-semibold">Type<select value={type} onChange={(event) => setType(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-3 text-sm"><option>General</option><option>Medical</option><option>Family</option><option>Work</option></select></label><div className="grid grid-cols-2 gap-3"><label className="grid gap-1 text-xs font-semibold">From<input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-3 text-sm" /></label><label className="grid gap-1 text-xs font-semibold">To<input required type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-3 text-sm" /></label></div><label className="grid gap-1 text-xs font-semibold">Reason<textarea required minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Explain your request" className="min-h-24 rounded-xl border border-slate-200 bg-white p-3 text-sm" /></label><button disabled={busy} className="rounded-xl bg-blue-600 py-3 text-sm font-bold text-white disabled:opacity-60">{busy ? "Submitting…" : "Submit request"}</button></form><section className="mt-6"><h2 className="text-base font-bold">Your requests</h2><div className="mt-3 grid gap-2">{items.map((item) => <article key={item.id} className="rounded-xl border border-slate-200 p-3"><div className="flex justify-between gap-3"><b className="text-sm">{item.type}</b><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.status === "approved" ? "bg-emerald-100 text-emerald-700" : item.status === "rejected" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>{item.status}</span></div><p className="mt-1 text-xs text-slate-500">{item.start_date} to {item.end_date}</p><p className="mt-2 text-sm text-slate-700">{item.reason}</p>{item.rejection_reason ? <p className="mt-2 text-xs text-rose-700">{item.rejection_reason}</p> : null}</article>)}{!items.length ? <p className="text-sm text-slate-500">No permission requests yet.</p> : null}</div></section></div>; }
function BibleView() { return <div><div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-xs text-slate-400"><Search className="size-4" />Search a verse or passage</div><div className="mt-5 rounded-[20px] bg-gradient-to-br from-[#143d8e] to-[#2964bd] p-5 text-white shadow-lg"><p className="text-[10px] text-blue-100">VERSE OF THE DAY</p><blockquote className="mt-3 font-serif text-[17px] leading-6">“The Lord is my strength and my shield; my heart trusts in him.”</blockquote><small className="mt-3 block font-bold text-amber-200">Psalm 28:7 NIV</small></div><section className="mt-6"><h2 className="text-base font-bold">Continue reading</h2><div className="mt-3 flex items-center gap-3 rounded-2xl border border-slate-200 p-3"><div className="rounded-lg bg-blue-50 px-2 py-1 text-center text-[9px] font-bold text-blue-700">JOHN<b className="block text-lg leading-4">15</b></div><div><b className="text-xs">Abide in me</b><p className="text-[10px] text-slate-500">Continue from verse 9</p></div><button className="ml-auto text-xs font-bold text-blue-700">Read</button></div></section><section className="mt-6"><h2 className="text-base font-bold">Browse books</h2><div className="mt-3 grid grid-cols-4 gap-2">{["John","Psalms","Romans","Genesis"].map((book, index) => <button key={book} className={`rounded-xl border p-3 text-[11px] font-bold ${index === 0 ? "border-blue-700 bg-blue-700 text-white" : "border-slate-200 text-blue-700"}`}>{book}</button>)}</div></section></div>; }
function DiscoverView({ forms }: { forms: Form[] }) { return <div><div className="mt-4 rounded-[18px] bg-gradient-to-br from-[#513b99] to-[#ab65ab] p-[18px] text-white"><p className="text-[10px] text-purple-100">NEW TO REVERENCE?</p><h2 className="mt-2 text-xl font-bold">There is a place for you here.</h2><button className="mt-4 rounded-lg bg-white px-3 py-2 text-[11px] font-bold text-purple-800">Plan your visit</button></div><section className="mt-6"><h2 className="text-base font-bold">Explore</h2><div className="mt-3 grid grid-cols-2 gap-3">{[{ icon:<Users />, title:"Groups", copy:"Find your people" },{ icon:<HandHeart />, title:"Forms", copy:"Submit a response" },{ icon:<Music />, title:"Music", copy:"Worship playlists" },{ icon:<Heart />, title:"Giving", copy:"Give with purpose" }].map((item) => <button key={item.title} className="min-h-[122px] rounded-2xl border border-slate-200 bg-white p-3 text-left"><span className="text-blue-700">{item.icon}</span><b className="mt-5 block text-[13px]">{item.title}</b><small className="mt-1 block text-[10px] text-slate-500">{item.copy}</small></button>)}</div></section><section className="mt-6"><h2 className="text-base font-bold">Active forms</h2><div className="mt-3 grid gap-2">{forms.slice(0, 3).map((form) => <article key={form.id} className="rounded-xl border border-slate-200 p-3"><b className="text-xs">{form.title}</b><p className={`mt-1 text-[10px] font-semibold ${form.submitted_at ? "text-emerald-600" : "text-amber-600"}`}>{form.submitted_at ? "Submitted" : "Awaiting your response"}</p></article>)}{!forms.length ? <p className="text-xs text-slate-500">No active forms right now.</p> : null}</div></section></div>; }
function ProfileView({ user, notices, pushStatus, pushBusy, onEnablePush, onInstall, onSignOut }: { user: MobileUser; notices: Notice[]; pushStatus: "idle" | "enabled" | "unsupported" | "unavailable"; pushBusy: boolean; onEnablePush: () => void; onInstall: () => void; onSignOut: () => void }) { return <div className="grid gap-5"><section className="rounded-3xl bg-slate-950 p-6 text-white"><div className="grid size-12 place-items-center rounded-full bg-blue-600 text-lg font-bold">{user.name.slice(0, 1).toUpperCase()}</div><h2 className="mt-4 text-xl font-bold">{user.name}</h2><p className="mt-1 text-sm text-slate-300">{user.email}</p><p className="mt-3 text-xs text-blue-200">You stay signed in on this device until you sign out or your account session is revoked.</p></section><section className="rounded-2xl border border-blue-100 bg-blue-50 p-4"><h2 className="font-bold text-blue-950">Phone notifications</h2><p className="mt-1 text-sm leading-5 text-slate-600">{pushStatus === "enabled" ? "Enabled for this device." : pushStatus === "unsupported" ? "This browser cannot receive app notifications." : pushStatus === "unavailable" ? "The server is waiting for notification keys." : "Receive account-specific alerts even when the app is closed."}</p>{pushStatus !== "enabled" && pushStatus !== "unsupported" ? <button onClick={onEnablePush} disabled={pushBusy} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-60">{pushBusy ? <LoaderCircle className="size-4 animate-spin" /> : <Bell className="size-4" />}Enable notifications</button> : null}</section><section><h2 className="font-bold">Notifications</h2><div className="mt-3 grid gap-2">{notices.map((notice) => <div key={notice.id} className={`rounded-xl p-3 text-sm ${notice.read ? "bg-slate-50" : "bg-blue-50"}`}><strong>{notice.title}</strong><p className="mt-1 text-slate-600">{notice.message}</p></div>)}{!notices.length ? <p className="text-sm text-slate-500">No notifications yet.</p> : null}</div></section><button onClick={onInstall} className="flex items-center justify-center gap-2 rounded-xl border border-blue-200 px-4 py-3 font-semibold text-blue-700"><Download className="size-4" />Install or add to Home Screen</button><button onClick={onSignOut} className="flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-3 font-semibold text-rose-700"><LogOut className="size-4" />Sign out on this device</button></div>; }
