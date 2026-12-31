"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  CornerUpLeft,
  Download,
  FileText,
  Gauge,
  Gavel,
  GraduationCap,
  Home,
  ListMusic,
  MailOpen,
  MapPin,
  Mars,
  Users,
  HandCoins,
  LoaderCircle,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Music,
  Paperclip,
  Phone,
  Send,
  ShieldCheck,
  User,
  UserCheck,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  MobileAnnouncementsView,
  MobileFinanceView,
  MobileMusicView,
  MobileWorkspaceView,
  MobileSocialView,
  MobileUsersView,
  type AdminDashboardSummary,
  type AnnouncementItem,
  type SongItem,
} from "@/components/mobile-feature-views";
import { MobileContributions } from "@/components/mobile-contributions";
import { MobileUsersManagementView } from "@/components/mobile-users-management-view";
import { MobileSettingsView } from "@/components/mobile-settings-view";
import {
  MobileFormsView,
  type FormItem,
  type FormResultItem,
  type MobileReportItem,
  type MobileFormDetailPayload,
  type MobileSubmissionDetailPayload,
} from "@/components/mobile-forms-view";
import {
  MobilePerformanceView,
  type MobilePerformanceData,
  type MobilePerformanceType,
} from "@/components/mobile-performance-view";
import {
  MobileDisciplineView,
  type MobileDisciplineData,
} from "@/components/mobile-discipline-view";
import {
  MobilePermissionView,
  type PermissionMemberOption,
  type PermissionRequestItem,
} from "@/components/mobile-permission-view";
import {
  mobileVisibleFeatures,
  permissionCapabilities,
  type MobilePermissionCapabilities,
  type MobileRole,
} from "@/lib/mobile-access";
import { educationLevelLabel } from "@/lib/education-rules";
import { membershipTypeLabel } from "@/lib/membership-types";

const BibleReader = dynamic(
  () =>
    import("@/components/bible-reader").then((module) => module.BibleReader),
  {
    loading: () => (
      <p role="status" className="py-8 text-center text-sm text-slate-600">
        Loading Bible?
      </p>
    ),
  },
);

const tokenKey = "reverence_mobile_access_token";
const pushPromptKey = (userId: number) =>
  `reverence_mobile_push_prompt_seen_${userId}`;

type MobileUser = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  marital_status?: string | null;
  membership_type?: string | null;
  occupation?: string | null;
  highest_education_level?: string | null;
  education_field_of_study?: string | null;
  province?: string | null;
  district?: string | null;
  sector?: string | null;
  cell?: string | null;
  village?: string | null;
  avatar_url?: string | null;
  roles?: MobileRole[];
  permissions?: string[];
  is_parent?: boolean;
};

type Notice = {
  id: number;
  title: string;
  message: string;
  type?: string;
  link?: string | null;
  read: boolean;
  created_at: string;
};

type Post = {
  id: number;
  body: string;
  author_id: number | null;
  author: string;
  created_at: string;
  reactions: number;
  comments: number;
  reply_to?: { id: number; body: string; author: string } | null;
  reaction_counts?: Record<string, number>;
  my_reaction?: string | null;
  edited?: boolean;
  attachment?: { name: string; image_type: string | null } | null;
};

function mergeCommunityPosts(...groups: Post[][]) {
  const byId = new Map<number, Post>();
  groups.forEach((group) =>
    group.forEach((post) => byId.set(post.id, post)),
  );
  return [...byId.values()].sort(
    (left, right) =>
      new Date(right.created_at).getTime() -
        new Date(left.created_at).getTime() ||
      right.id - left.id,
  );
}

type MessageGesture = {
  postId: number;
  pointerId: number;
  startX: number;
  startY: number;
  horizontal: boolean;
  longPress: boolean;
  timer: number | null;
};

type Tab =
  | "home"
  | "bible"
  | "community"
  | "discipline"
  | "permission"
  | "performance"
  | "workspace"
  | "social"
  | "announcements"
  | "music"
  | "finance"
  | "forms"
  | "users"
  | "settings"
  | "profile";

function messageFrom(value: unknown, fallback: string) {
  return typeof value === "object" &&
    value &&
    "message" in value &&
    typeof value.message === "string"
    ? value.message
    : fallback;
}

function vapidKey(value: string) {
  const padded = `${value}${"=".repeat((4 - (value.length % 4)) % 4)}`
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = window.atob(padded);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

const defaultPermissionCaps: MobilePermissionCapabilities = {
  view_own: false,
  view_all: false,
  create: false,
  approve: false,
  delete: false,
};

export function MobileAppClient() {
  const [initialCommunityDeepLink] = useState<{
    postId: number | null;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get("feature") !== "community") return null;
    const value = Number(params.get("messageId"));
    return {
      postId: Number.isSafeInteger(value) && value > 0 ? value : null,
    };
  });
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<MobileUser | null>(null);
  const [tab, setActiveTab] = useState<Tab>(() =>
    initialCommunityDeepLink ? "community" : "home",
  );
  const [communityTargetPostId, setCommunityTargetPostId] = useState<
    number | null
  >(() => initialCommunityDeepLink?.postId ?? null);
  const [adminFinanceSelected, setAdminFinanceSelected] = useState(false);
  const setTab = useCallback((next: Tab) => {
    setAdminFinanceSelected(false);
    setActiveTab(next);
    if (next !== "community") setCommunityTargetPostId(null);
  }, []);
  const clearCommunityDeepLink = useCallback(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("feature") !== "community") return;
    url.searchParams.delete("feature");
    url.searchParams.delete("messageId");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }, []);
  useEffect(() => {
    if (tab !== "community") window.scrollTo({ top: 0, behavior: "instant" });
  }, [tab]);
  const [loading, setLoading] = useState(true);
  const [loginBusy, setLoginBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [deferredPrompt, setDeferredPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string }>;
  } | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const noticesRef = useRef<Notice[]>([]);
  const [olderUnread, setOlderUnread] = useState(0);
  const [chatCursor, setChatCursor] = useState<number | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [canPost, setCanPost] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [forms, setForms] = useState<FormItem[]>([]);
  const [formResults, setFormResults] = useState<FormResultItem[]>([]);
  const [mobileReports, setMobileReports] = useState<MobileReportItem[]>([]);
  const [communityText, setCommunityText] = useState("");
  const [communityFile, setCommunityFile] = useState<File | null>(null);
  const [communityBusy, setCommunityBusy] = useState(false);
  const [communityReplyTo, setCommunityReplyTo] = useState<Post | null>(null);
  const [communityEditing, setCommunityEditing] = useState<Post | null>(null);
  const [permissions, setPermissions] = useState<PermissionRequestItem[]>([]);
  const [permissionCaps, setPermissionCaps] =
    useState<MobilePermissionCapabilities>(defaultPermissionCaps);
  const [permissionUsers, setPermissionUsers] = useState<
    PermissionMemberOption[]
  >([]);
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [disciplineData, setDisciplineData] =
    useState<MobileDisciplineData | null>(null);
  const [disciplineBusy, setDisciplineBusy] = useState(false);
  const [adminSummary, setAdminSummary] =
    useState<AdminDashboardSummary | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [catalog, setCatalog] = useState<{ query: string; cursor?: number }>({
    query: "",
  });
  const [nextSong, setNextSong] = useState<number | null>(null);
  const [songState, setSongState] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [songs, setSongs] = useState<SongItem[]>([]);
  const [socialData, setSocialData] = useState<any>(null);
  const [performanceFailed, setPerformanceFailed] = useState(false);
  const [performanceData, setPerformanceData] =
    useState<MobilePerformanceData | null>(null);
  const [performanceType, setPerformanceType] =
    useState<MobilePerformanceType>("attendance");
  const [performanceBusy, setPerformanceBusy] = useState(false);
  const [featureBusy, setFeatureBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsBusy, setNotificationsBusy] = useState(false);
  const [noticeError, setNoticeError] = useState("");
  const [pushStatus, setPushStatus] = useState<
    "idle" | "enabled" | "unsupported" | "unavailable"
  >("idle");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushPromptOpen, setPushPromptOpen] = useState(false);

  const features = useMemo(() => mobileVisibleFeatures(user ?? {}), [user]);

  const request = useCallback(
    async (path: string, options: RequestInit = {}) => {
      const response = await fetch(path, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...options.headers,
        },
      });
      if (response.status === 401) {
        window.localStorage.removeItem(tokenKey);
        setToken(null);
        setUser(null);
        throw new Error("Your sign-in has ended. Please sign in again.");
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          messageFrom(payload, "Something went wrong. Please try again."),
        );
      return payload;
    },
    [token],
  );

  function updateNotices(updater: Notice[] | ((current: Notice[]) => Notice[])) {
    const next =
      typeof updater === "function" ? updater(noticesRef.current) : updater;
    noticesRef.current = next;
    setNotices(next);
  }

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      const savedToken = window.localStorage.getItem(tokenKey);
      if (!savedToken) {
        const mobileGoogleSignIn =
          new URLSearchParams(window.location.search).get("mobile_google") ===
          "1";
        if (!mobileGoogleSignIn) {
          if (active) setLoading(false);
          return;
        }

        try {
          const response = await fetch("/api/mobile/auth/google/complete", {
            cache: "no-store",
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok || typeof payload.access_token !== "string") {
            throw new Error(
              messageFrom(payload, "Unable to finish Google sign-in."),
            );
          }
          window.localStorage.setItem(tokenKey, payload.access_token);
          if (active) {
            setToken(payload.access_token);
            setUser(payload.user);
            if (!initialCommunityDeepLink) setTab("home");
          }
        } catch (reason) {
          if (active)
            setError(
              reason instanceof Error
                ? reason.message
                : "Unable to finish Google sign-in.",
            );
        } finally {
          const currentUrl = new URL(window.location.href);
          currentUrl.searchParams.delete("mobile_google");
          window.history.replaceState(
            window.history.state,
            "",
            `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
          );
          if (active) setLoading(false);
        }
        return;
      }
      try {
        const response = await fetch("/api/mobile/auth/me", {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        const payload = await response.json();
        if (!response.ok) throw new Error();
        if (active) {
          setToken(savedToken);
          setUser(payload.user);
        }
      } catch {
        window.localStorage.removeItem(tokenKey);
      } finally {
        if (active) setLoading(false);
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, [initialCommunityDeepLink, setTab]);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(
        event as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: string }>;
        },
      );
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((registration) => registration.update())
        .catch(() => undefined);
    }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  useEffect(() => {
    if (!token || !user) return;
    let active = true;
    const roleFeatures = mobileVisibleFeatures(user);
    const fallbackCaps = permissionCapabilities(user.permissions);

    async function fetchJson(path: string) {
      const response = await fetch(path, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.status === 401) {
        window.localStorage.removeItem(tokenKey);
        if (active) {
          setToken(null);
          setUser(null);
        }
        throw new Error("Unauthorized");
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error();
      return payload;
    }

    fetchJson("/api/mobile/member?feature=notifications&limit=20")
      .then((data) => {
        if (!active) return;
        const items: Notice[] = data.items ?? [];
        updateNotices(items);
        setOlderUnread(
          Math.max(
            0,
            (data.unread_count ?? 0) -
              items.filter((item) => !item.read).length,
          ),
        );
      })
      .catch(() => undefined);
    const targetPostId = initialCommunityDeepLink?.postId ?? null;
    const communityQuery = new URLSearchParams({ limit: "20" });
    if (initialCommunityDeepLink) {
      if (targetPostId) communityQuery.set("message_id", String(targetPostId));
      else clearCommunityDeepLink();
    }
    fetchJson(`/api/mobile/community?${communityQuery}`)
      .then((data) => {
        if (active) {
          const items: Post[] = data.items ?? [];
          setPosts(items);
          setCanPost(data.can_write === true);
          setChatCursor(data.next_cursor ?? null);
          if (
            targetPostId &&
            !items.some((post) => post.id === targetPostId)
          ) {
            setCommunityTargetPostId(null);
            clearCommunityDeepLink();
          }
        }
      })
      .catch(() => undefined);

    if (roleFeatures.forms) {
      fetchJson("/api/mobile/forms")
        .then((data) => {
          if (!active) return;
          setForms(data.items ?? []);
          setFormResults(data.my_results ?? []);
        })
        .catch(() => undefined);
      if (roleFeatures.intercessionReports) {
        fetchJson("/api/mobile/admin/reports")
          .then((data) => {
            if (active) setMobileReports(data.reports ?? []);
          })
          .catch(() => undefined);
      }
    }

    if (roleFeatures.permission) {
      fetchJson("/api/mobile/permissions")
        .then((data) => {
          if (!active) return;
          setPermissions(data.items ?? []);
          setPermissionCaps(data.permissions ?? fallbackCaps);
          setPermissionUsers(data.users ?? []);
        })
        .catch(() => undefined);
    }

    if (roleFeatures.disciplineDpt) {
      fetchJson("/api/mobile/discipline")
        .then((data) => {
          if (active) setDisciplineData(data);
        })
        .catch(() => undefined);
    }

    if (roleFeatures.hasAdminWorkspace) {
      fetchJson("/api/mobile/admin")
        .then((data) => {
          if (active) setAdminSummary(data);
        })
        .catch(() => undefined);
    }

    if (roleFeatures.announcementsManage) {
      fetchJson("/api/mobile/admin/announcements")
        .then((data) => {
          if (active) setAnnouncements(data.items ?? []);
        })
        .catch(() => undefined);
    } else if (roleFeatures.announcements) {
      fetchJson("/api/mobile/member?feature=announcements")
        .then((data) => {
          if (active) setAnnouncements(data.items ?? []);
        })
        .catch(() => undefined);
    }

    if (roleFeatures.socialDpt || roleFeatures.family) {
      fetchJson("/api/mobile/admin/social")
        .then((data) => {
          if (active) setSocialData(data);
        })
        .catch(() => undefined);
    }
    if (roleFeatures.performance) {
      fetchJson("/api/mobile/member?feature=performance")
        .then((data) => {
          if (active) {
            setPerformanceData(data);
            setPerformanceFailed(false);
          }
        })
        .catch(() => {
          if (active) setPerformanceFailed(true);
        });
    }

    if ("PushManager" in window && "serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then((registration) => registration.pushManager.getSubscription())
        .then((subscription) => {
          if (!active) return;
          if (subscription) setPushStatus("enabled");
          else if (!window.localStorage.getItem(pushPromptKey(user.id)))
            setPushPromptOpen(true);
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
    // Loading happens once after a valid mobile session is restored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.id]);

  const refreshCommunityPosts = useCallback(
    async (
      targetPostId = communityTargetPostId,
      isActive: () => boolean = () => true,
    ) => {
      const latest = await request("/api/mobile/community?limit=20");
      if (!isActive()) return;
      const latestItems: Post[] = latest.items ?? [];
      setCanPost(latest.can_write === true);

      if (!targetPostId) {
        setPosts(latestItems);
        setChatCursor(latest.next_cursor ?? null);
        return;
      }

      const around = await request(
        `/api/mobile/community?limit=20&message_id=${targetPostId}`,
      );
      if (!isActive()) return;
      const aroundItems: Post[] = around.items ?? [];
      if (!aroundItems.some((post) => post.id === targetPostId)) {
        setPosts(latestItems);
        setChatCursor(latest.next_cursor ?? null);
        setCommunityTargetPostId(null);
        clearCommunityDeepLink();
        return;
      }

      setPosts((current) =>
        mergeCommunityPosts(current, latestItems, aroundItems),
      );
      setChatCursor(around.next_cursor ?? null);
    },
    [clearCommunityDeepLink, communityTargetPostId, request],
  );

  useEffect(() => {
    if (!token || !user?.id || tab !== "community") return;
    let active = true;
    const refresh = async () => {
      try {
        await refreshCommunityPosts(communityTargetPostId, () => active);
      } catch {
        /* keep the current chat visible during a transient refresh failure */
      }
    };
    const timer = window.setInterval(refresh, 8000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [
    communityTargetPostId,
    refreshCommunityPosts,
    tab,
    token,
    user?.id,
  ]);

  async function refreshAdminSummary() {
    if (!features.hasAdminWorkspace) return;
    await request("/api/mobile/admin")
      .then(setAdminSummary)
      .catch(() => undefined);
  }

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginBusy(true);
    setError("");
    try {
      const response = await fetch("/api/mobile/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(messageFrom(payload, "Unable to sign in."));
      window.localStorage.setItem(tokenKey, payload.access_token);
      setToken(payload.access_token);
      setUser(payload.user);
      setPassword("");
      if (!initialCommunityDeepLink) setTab("home");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to sign in.");
    } finally {
      setLoginBusy(false);
    }
  }

  function signInWithGoogle() {
    const nextParams = new URLSearchParams({ mobile_google: "1" });
    const currentParams = new URLSearchParams(window.location.search);
    if (currentParams.get("feature") === "community") {
      nextParams.set("feature", "community");
      const messageId = currentParams.get("messageId");
      if (messageId && /^\d+$/.test(messageId))
        nextParams.set("messageId", messageId);
    }
    const query = new URLSearchParams({
      next: `/app?${nextParams.toString()}`,
    });
    window.location.assign(`/api/auth/google?${query.toString()}`);
  }

  async function loadEarlierPosts() {
    if (!chatCursor || loadingHistory) return;
    setLoadingHistory(true);
    try {
      const data = await request(
        "/api/mobile/community?limit=20&cursor=" + chatCursor,
      );
      setPosts((current) => [...current, ...data.items]);
      setChatCursor(data.next_cursor ?? null);
    } catch {
      setError("Couldn?t load earlier messages. Please try again.");
    } finally {
      setLoadingHistory(false);
    }
  }

  async function sendPost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!communityText.trim() && !communityFile) return;
    setCommunityBusy(true);
    setError("");
    try {
      if (communityEditing) {
        const data = await request("/api/mobile/community", {
          method: "PATCH",
          body: JSON.stringify({
            action: "edit",
            post_id: communityEditing.id,
            body: communityText.trim(),
          }),
        });
        if (data.ok !== false)
          setPosts((current) =>
            current.map((post) =>
              post.id === communityEditing.id
                ? { ...post, body: communityText.trim(), edited: true }
                : post,
            ),
          );
        setCommunityEditing(null);
        setCommunityText("");
        return;
      }
      const form = new FormData();
      form.set("body", communityText.trim());
      if (communityReplyTo)
        form.set("reply_to_id", String(communityReplyTo.id));
      if (communityFile) form.set("attachment", communityFile);
      const response = await fetch("/api/mobile/community", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(messageFrom(payload, "Unable to send message."));
      const data = payload;
      setPosts((current) => [data.item, ...current]);
      setCommunityTargetPostId(null);
      clearCommunityDeepLink();
      setCommunityText("");
      setCommunityFile(null);
      setCommunityReplyTo(null);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to send message.",
      );
    } finally {
      setCommunityBusy(false);
    }
  }

  async function communityAction(action: Record<string, unknown>) {
    try {
      await request("/api/mobile/community", {
        method: "PATCH",
        body: JSON.stringify(action),
      });
      await refreshCommunityPosts();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to update this message.",
      );
    }
  }

  async function savePermission(
    data: {
      user_id?: number;
      type: string;
      start_date: string;
      end_date: string;
      reason: string;
    },
    id?: number,
  ) {
    setPermissionBusy(true);
    setError("");
    try {
      const result = await request("/api/mobile/permissions", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(id ? { ...data, id, action: "update" } : data),
      });
      if (result.item) {
        setPermissions((current) =>
          id
            ? current.map((item) => (item.id === id ? result.item : item))
            : [result.item, ...current],
        );
      }
      void refreshAdminSummary();
    } catch (reason) {
      return reason instanceof Error
        ? reason.message
        : "Unable to submit your request.";
    } finally {
      setPermissionBusy(false);
    }
  }

  async function approvePermission(id: number) {
    setPermissionBusy(true);
    setError("");
    try {
      const result = await request("/api/mobile/permissions", {
        method: "PATCH",
        body: JSON.stringify({ action: "approve", id }),
      });
      if (result.item) {
        setPermissions((current) =>
          current.map((item) => (item.id === id ? result.item : item)),
        );
      }
      await refreshAdminSummary();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to approve the request.",
      );
    } finally {
      setPermissionBusy(false);
    }
  }

  async function rejectPermission(id: number, rejectionReason: string) {
    setPermissionBusy(true);
    setError("");
    try {
      const result = await request("/api/mobile/permissions", {
        method: "PATCH",
        body: JSON.stringify({
          action: "reject",
          id,
          rejection_reason: rejectionReason,
        }),
      });
      if (result.item) {
        setPermissions((current) =>
          current.map((item) => (item.id === id ? result.item : item)),
        );
      }
      await refreshAdminSummary();
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to reject the request.",
      );
      return false;
    } finally {
      setPermissionBusy(false);
    }
  }

  async function deletePermission(id: number) {
    setPermissionBusy(true);
    setError("");
    try {
      await request(`/api/mobile/permissions?id=${id}`, { method: "DELETE" });
      setPermissions((current) => current.filter((item) => item.id !== id));
      await refreshAdminSummary();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to delete the request.",
      );
    } finally {
      setPermissionBusy(false);
    }
  }

  async function saveDiscipline(body: unknown) {
    setDisciplineBusy(true);
    setError("");
    try {
      await request("/api/mobile/discipline", {
        method: "POST",
        body: JSON.stringify(body),
      });
      const data = await request("/api/mobile/discipline");
      setDisciplineData(data);
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to save Discipline.",
      );
      return false;
    } finally {
      setDisciplineBusy(false);
    }
  }

  async function createAnnouncement(data: {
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
  }) {
    setFeatureBusy(true);
    setError("");
    try {
      const result = await request("/api/mobile/admin/announcements", {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (result.item) setAnnouncements((current) => [result.item, ...current]);
      await refreshAdminSummary();
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to publish announcement.",
      );
      return false;
    } finally {
      setFeatureBusy(false);
    }
  }

  function findSongs(query: string, cursor?: number) {
    setSongState("loading");
    if (!cursor) setSongs([]);
    setCatalog({ query, cursor });
  }

  useEffect(() => {
    if (
      !token ||
      tab !== "music" ||
      !(features.musicDpt || features.playlists || features.managePlaylists)
    )
      return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: catalog.query.trim(),
      limit: "30",
    });
    if (catalog.cursor) params.set("cursor", String(catalog.cursor));
    const path = features.musicDpt
      ? "/api/mobile/admin/music?"
      : "/api/mobile/member?feature=music&";
    const timer = window.setTimeout(
      async () => {
        try {
          const data = await request(path + params, {
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          setSongs((current) =>
            catalog.cursor
              ? [
                  ...current.filter(
                    (song) =>
                      !data.items.some((item: SongItem) => item.id === song.id),
                  ),
                  ...data.items,
                ]
              : data.items,
          );
          setNextSong(data.next_cursor);
          setSongState("ready");
        } catch {
          if (!controller.signal.aborted) setSongState("failed");
        }
      },
      catalog.query && !catalog.cursor ? 250 : 0,
    );
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    tab,
    catalog,
    token,
    features.musicDpt,
    features.playlists,
    features.managePlaylists,
    request,
  ]);

  async function createSong(data: {
    title: string;
    artist?: string;
    tempo?: number | null;
  }) {
    setFeatureBusy(true);
    setError("");
    try {
      const result = await request("/api/mobile/admin/music", {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (!result.item) throw new Error("Unable to add song.");
      findSongs(data.title);
      void refreshAdminSummary();
      return result.item as SongItem;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to add song.",
      );
      return null;
    } finally {
      setFeatureBusy(false);
    }
  }

  async function install() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      setDeferredPrompt(null);
      return;
    }
    setError(
      "On iPhone: tap Share, then Add to Home Screen. On Android: use your browser menu and choose Install app.",
    );
  }

  async function retryPerformance() {
    setPerformanceFailed(false);
    try {
      setPerformanceData(
        await request("/api/mobile/member?feature=performance"),
      );
    } catch {
      setPerformanceFailed(true);
    }
  }

  async function filterPerformanceRange(from: string, to: string) {
    setPerformanceBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ feature: "performance", from, to });
      const data = await request(`/api/mobile/member?${params.toString()}`);
      setPerformanceData(data);
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load performance details.",
      );
      return false;
    } finally {
      setPerformanceBusy(false);
    }
  }

  async function loadFormDetail(formId: number, editMode = false) {
    return request(
      `/api/mobile/forms/${formId}${editMode ? "?edit=1" : ""}`,
    ) as Promise<MobileFormDetailPayload>;
  }

  async function loadFormSubmissionSummary(formId: number) {
    return request(`/api/mobile/admin/forms/${formId}/submissions`) as Promise<{
      summaries: Array<{
        questionId: string;
        label: string;
        kind: string;
        responseCount: number;
        totalSubmissions: number;
        series: Array<{ label: string; count: number; percentage: number }>;
        textResponses: string[];
        average: number | null;
      }>;
      totalSubmissions: number;
      records: Array<{
        name: string;
        score: number | null;
        submittedAt: string;
        answers: unknown[];
      }>;
    }>;
  }

  async function submitFormInApp(formId: number, formData: FormData) {
    const response = await fetch(`/api/mobile/forms/${formId}`, {
      method: "POST",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    if (response.status === 401) {
      window.localStorage.removeItem(tokenKey);
      setToken(null);
      setUser(null);
      return {
        ok: false,
        message: "Your sign-in has ended. Please sign in again.",
      };
    }
    const payload = await response.json().catch(() => ({}));
    return {
      ok: Boolean(response.ok && payload.ok),
      message: messageFrom(payload, "Unable to submit this form."),
      score: payload.score ?? null,
      earnedPoints: payload.earnedPoints ?? null,
      totalPoints: payload.totalPoints ?? null,
      responseDetails: payload.responseDetails ?? [],
      submissionId: payload.submissionId,
    };
  }

  async function loadSubmissionDetail(submissionId: number) {
    return request(
      `/api/mobile/forms/submissions/${submissionId}`,
    ) as Promise<MobileSubmissionDetailPayload>;
  }

  async function refreshMobileForms() {
    const data = await request("/api/mobile/forms");
    setForms(data.items ?? []);
    setFormResults(data.my_results ?? []);
  }

  function openPerformance(nextType: MobilePerformanceType = "attendance") {
    setPerformanceType(nextType);
    setTab("performance");
  }

  async function markNoticeRead(notificationId: number) {
    setNoticeError("");
    updateNotices((current) =>
      current.map((item) =>
        item.id === notificationId ? { ...item, read: true } : item,
      ),
    );
    await request("/api/mobile/member", {
      method: "PATCH",
      keepalive: true,
      body: JSON.stringify({ notification_id: notificationId }),
    }).catch(() => {
      updateNotices((current) =>
        current.map((item) =>
          item.id === notificationId ? { ...item, read: false } : item,
        ),
      );
      setNoticeError(
        "Couldn’t mark this notification as read. Please try again.",
      );
    });
  }

  const markCommunityMessagesRead = useCallback(
    async (messageIds: number[]) => {
      try {
        const result = await request("/api/mobile/member", {
          method: "PATCH",
          body: JSON.stringify({ community_message_ids: messageIds }),
        });
        const notificationIds = new Set<number>(result.notification_ids ?? []);
        const nextNotices = noticesRef.current.map((notice) =>
          notificationIds.has(notice.id) ? { ...notice, read: true } : notice,
        );
        if (notificationIds.size) updateNotices(nextNotices);
        if (typeof result.unread_count === "number") {
          setOlderUnread(
            Math.max(
              0,
              result.unread_count -
                nextNotices.filter((notice) => !notice.read).length,
            ),
          );
        }
      } catch (error) {
        setError(
          error instanceof Error
            ? error.message
            : "Unable to sync chat notification read status.",
        );
        throw error;
      }

      if ("serviceWorker" in navigator) {
        try {
          const registration = await navigator.serviceWorker.ready;
          registration.active?.postMessage({
            type: "community-messages-read",
            messageIds,
          });
        } catch (error) {
          console.error("Could not dismiss read community push notifications.", error);
        }
      }
    },
    [request],
  );

  async function markAllNoticesRead() {
    setNotificationsBusy(true);
    setNoticeError("");
    try {
      await request("/api/mobile/member", {
        method: "PATCH",
        body: JSON.stringify({ mark_all_read: true }),
      });
      setOlderUnread(0);
      updateNotices((current) => current.map((item) => ({ ...item, read: true })));
    } catch {
      setNoticeError("Couldn’t mark all as read. Please try again.");
    } finally {
      setNotificationsBusy(false);
    }
  }

  function resolveNoticeTab(notice: Notice): Tab | null {
    const link = (notice.link ?? "").toLowerCase();
    const type = (notice.type ?? "").toLowerCase();
    if (
      (type === "permission" || link.includes("/admin/discipline")) &&
      features.permission
    )
      return "permission";
    if ((type === "form" || link.includes("/admin/forms")) && features.forms)
      return "forms";
    if (
      (type === "announcement" || link.includes("/admin/announcements")) &&
      (features.announcements || features.announcementsManage)
    ) {
      return "announcements";
    }
    if (
      (type.includes("expense") ||
        type.includes("finance") ||
        link.includes("/admin/finance") ||
        link.includes("/admin/contributions")) &&
      (features.financeDpt || features.contributions)
    ) {
      return "finance";
    }
    if (
      link.includes("/admin/music") &&
      (features.playlists || features.musicDpt || features.managePlaylists)
    )
      return "music";
    if (link.includes("/admin/community")) return "community";
    if (
      features.hasAdminWorkspace &&
      (type === "pending_user" || type === "task")
    )
      return "workspace";
    return null;
  }

  function openNotice(notice: Notice) {
    setNotificationsOpen(false);
    setPushPromptOpen(false);

    if (!notice.read) void markNoticeRead(notice.id);
    const targetTab = resolveNoticeTab(notice);
    if (targetTab) setTab(targetTab);
  }

  function signOut() {
    window.localStorage.removeItem(tokenKey);
    setToken(null);
    setUser(null);
    setAdminSummary(null);
    setCanPost(false);
    setChatCursor(null);
    setCommunityText("");
    setPosts([]);
    updateNotices([]);
    setOlderUnread(0);
    setNoticeError("");
    setDisciplineData(null);
    setAnnouncements([]);
    setPerformanceFailed(false);
    findSongs("");
    setMenuOpen(false);
    setPushPromptOpen(false);
    setPushStatus("idle");
    setPermissions([]);
    setPermissionUsers([]);
    setPerformanceData(null);
    setForms([]);
    setFormResults([]);
    setNotificationsOpen(false);
    setTab("home");
  }

  function dismissPushPrompt() {
    if (user) window.localStorage.setItem(pushPromptKey(user.id), "1");
    setPushPromptOpen(false);
  }

  async function enablePush() {
    setPushBusy(true);
    setError("");
    try {
      if (!("PushManager" in window) || !("serviceWorker" in navigator)) {
        setPushStatus("unsupported");
        throw new Error(
          "Notifications are not supported by this browser. On iPhone, install the app to the Home Screen first.",
        );
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error(
          "Notifications were not allowed. You can enable them later in your device settings.",
        );
      }
      const config = await request("/api/mobile/web-push");
      if (!config.enabled || !config.public_key) {
        setPushStatus("unavailable");
        throw new Error(
          "Notifications are not configured yet. Please ask an administrator to add the VAPID keys in Vercel.",
        );
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKey(config.public_key),
      });
      await request("/api/mobile/web-push", {
        method: "POST",
        body: JSON.stringify(subscription),
      });
      setPushStatus("enabled");
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to enable notifications.",
      );
      return false;
    } finally {
      setPushBusy(false);
    }
  }

  async function announcementAction(
    id: number,
    action: "publish" | "unpublish" | "email" | "delete",
  ) {
    setFeatureBusy(true);
    setError("");
    try {
      await request(
        action === "delete"
          ? `/api/mobile/admin/announcements?id=${id}`
          : "/api/mobile/admin/announcements",
        action === "delete"
          ? { method: "DELETE" }
          : { method: "PATCH", body: JSON.stringify({ id, action }) },
      );
      const data = await request("/api/mobile/admin/announcements");
      setAnnouncements(data.items ?? []);
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to update announcement.",
      );
      return false;
    } finally {
      setFeatureBusy(false);
    }
  }

  async function updateAnnouncement(
    id: number,
    data: {
      title: string;
      content: string;
      priority: "normal" | "high" | "urgent";
      status: "active" | "scheduled" | "draft";
      scheduledDate?: string;
      expiryDate?: string;
    },
  ) {
    setFeatureBusy(true);
    try {
      await request("/api/mobile/admin/announcements", {
        method: "PATCH",
        body: JSON.stringify({ id, ...data }),
      });
      const refreshed = await request("/api/mobile/admin/announcements");
      setAnnouncements(refreshed.items ?? []);
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to edit announcement.",
      );
      return false;
    } finally {
      setFeatureBusy(false);
    }
  }

  async function disablePush() {
    setPushBusy(true);
    setError("");
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await request("/api/mobile/web-push", {
            method: "DELETE",
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          });
          await subscription.unsubscribe();
        }
      }
      setPushStatus("idle");
      if (user) window.localStorage.removeItem(pushPromptKey(user.id));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to disable notifications.",
      );
    } finally {
      setPushBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[linear-gradient(145deg,#0b3b91_0%,#1769d1_52%,#eaf3ff_52%,#ffffff_100%)] px-6 text-slate-800">
        <div className="flex w-full max-w-xs flex-col items-center rounded-[2rem] bg-white/95 px-8 py-9 text-center shadow-[0_24px_70px_rgba(4,31,86,.28)] backdrop-blur">
          <Image
            src="/reverence-logo-transparent.png"
            alt="Reverence Worship Team"
            width={240}
            height={106}
            priority
            className="h-auto w-full max-w-[210px] object-contain"
          />
          <div className="mt-6 flex items-center gap-2 text-xs font-semibold text-slate-500">
            <LoaderCircle
              className="size-4 animate-spin text-blue-600"
              aria-label="Loading"
            />
            Preparing your app…
          </div>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[radial-gradient(circle_at_top,rgba(37,99,235,.16),transparent_18rem),linear-gradient(180deg,#eff6ff_0%,#fff_48%,#f8fafc_100%)] px-4 py-6 text-slate-900">
        <section className="w-full max-w-sm overflow-hidden rounded-[1.25rem] bg-white shadow-[0_18px_45px_rgba(30,64,175,.14)]">
          <div className="flex justify-center px-6 pt-6">
            <Image
              src="/reverence-logo-transparent.png"
              alt="Reverence Worship Team"
              width={280}
              height={123}
              sizes="280px"
              className="h-auto w-full max-w-[280px] object-contain"
              priority
            />
          </div>
          <div className="p-6">
            <h1 className="font-serif text-[1.8rem] font-extrabold text-slate-900">
              Sign In
            </h1>
            <form className="mt-6 grid gap-4" onSubmit={signIn}>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Email Address
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="name@example.com"
                  className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Password
                <input
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="Enter password"
                  className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                />
              </label>
              {error ? (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {error}
                </p>
              ) : null}
              <button
                disabled={loginBusy}
                className="mt-2 flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 font-bold text-white transition hover:bg-blue-700 disabled:opacity-60"
              >
                {loginBusy ? (
                  <LoaderCircle className="size-5 animate-spin" />
                ) : null}
                Sign in
              </button>
            </form>
            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-medium text-slate-400">or</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 shadow-sm transition hover:border-blue-200 hover:bg-blue-50/50"
            >
              <span
                className="flex size-6 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-100"
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" className="size-4">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06L5.84 9.9C6.71 7.31 9.14 5.38 12 5.38z"
                  />
                </svg>
              </span>
              Continue with Google
            </button>
          </div>
        </section>
      </main>
    );
  }

  const pendingPermissionsCount = permissions.filter(
    (item) => item.status === "pending",
  ).length;
  const personalFinance =
    features.contributions && (!features.financeDpt || !adminFinanceSelected);
  const headerTitles: Record<Exclude<Tab, "home">, string> = {
    bible: "Bible",
    community: "Chats",
    discipline: "Discipline",
    permission: permissionCaps.view_all
      ? "Permission Requests"
      : "Permission Request",
    performance: "My Performance",
    workspace: "Role Workspace",
    social: "Social",
    announcements: "Announcements",
    music: "Music",
    finance: personalFinance ? "My Contributions" : "Finance",
    forms: features.intercessionDpt
      ? "Intercession & Spiritual Action Plans"
      : "Forms",
    users: "User Management",
    settings: "Settings",
    profile: "Profile",
  };

  const permissionView = features.permission ? (
    <MobilePermissionView
      currentUserId={user.id}
      permissions={permissionCaps}
      users={permissionUsers}
      items={permissions}
      busy={permissionBusy}
      onSave={savePermission}
      onApprove={approvePermission}
      onReject={rejectPermission}
      onDelete={deletePermission}
    />
  ) : (
    <p className="text-sm text-slate-600">You do not have access to permission requests.</p>
  );

  function navigateFromMenu(nextTab: Tab) {
    setTab(nextTab);
    setMenuOpen(false);
  }

  return (
    <main className="min-h-dvh bg-slate-100 text-slate-900">
      <div className="mobile-shell mx-auto min-h-dvh max-w-md bg-slate-50 shadow-2xl shadow-slate-950/10">
        {tab !== "home" ? (
          <header
            inert={menuOpen}
            className="border-b border-blue-100 bg-linear-to-r from-white to-blue-50 px-4 py-4"
          >
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMenuOpen(true)}
                className="grid size-11 shrink-0 place-items-center rounded-2xl bg-blue-700 text-white shadow-sm"
                aria-label="Open menu"
              >
                <Menu className="size-5" />
              </button>
              <h1 className="text-xl font-bold tracking-tight text-blue-950">
                {headerTitles[tab]}
              </h1>
            </div>
          </header>
        ) : null}

        <section
          inert={menuOpen}
          className={
            tab === "home" ? "" : "mobile-content px-3 py-4 min-[375px]:px-4"
          }
        >
          {error ? (
            <div className="mb-4 flex items-start justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p>{error}</p>
              <button
                onClick={() => setError("")}
                aria-label="Dismiss message"
                className="shrink-0 text-amber-600"
              >
                <X className="size-4" />
              </button>
            </div>
          ) : null}

          {tab === "home" ? (
            <HomeView
              user={user}
              features={features}
              performanceData={performanceData}
              performanceFailed={performanceFailed}
              pendingPermissionsCount={pendingPermissionsCount}
              notices={notices}
              olderUnread={olderUnread}
              notificationsOpen={notificationsOpen}
              notificationsBusy={notificationsBusy}
              noticeError={noticeError}
              onToggleNotifications={() =>
                setNotificationsOpen((current) => !current)
              }
              onCloseNotifications={() => setNotificationsOpen(false)}
              onOpenNotice={openNotice}
              onMarkNoticeRead={(id) => void markNoticeRead(id)}
              onMarkAllNoticesRead={() => void markAllNoticesRead()}
              onMenu={() => {
                setNotificationsOpen(false);
                setMenuOpen(true);
              }}
              onNavigate={(nextTab) => {
                setNotificationsOpen(false);
                setTab(nextTab);
              }}
              onOpenPerformance={(type) => {
                setNotificationsOpen(false);
                openPerformance(type);
              }}
            />
          ) : null}

          {tab === "bible" && features.bible ? <BibleReader /> : null}

          {tab === "community" ? (
            <CommunityView
              userId={user.id}
              isAdmin={
                user.roles?.some(
                  (role) =>
                    role.name === "admin" || role.name === "super-admin",
                ) ?? false
              }
              token={token}
              posts={posts}
              onReadMessages={markCommunityMessagesRead}
              targetMessageId={communityTargetPostId}
              onTargetMessageShown={clearCommunityDeepLink}
              canPost={canPost}
              loadEarlier={chatCursor ? loadEarlierPosts : undefined}
              loadingEarlier={loadingHistory}
              text={communityText}
              busy={communityBusy}
              file={communityFile}
              onFile={setCommunityFile}
              onText={setCommunityText}
              onSubmit={sendPost}
              replyTo={communityReplyTo}
              editing={communityEditing}
              onReply={setCommunityReplyTo}
              onEdit={(post) => {
                setCommunityEditing(post);
                setCommunityText(post.body);
                setCommunityFile(null);
              }}
              onCancelEdit={() => {
                setCommunityEditing(null);
                setCommunityText("");
              }}
              onAction={communityAction}
            />
          ) : null}

          {tab === "permission" ? permissionView : null}

          {tab === "discipline" ? (
            <MobileDisciplineView
              data={disciplineData}
              busy={disciplineBusy}
              onSave={saveDiscipline}
              permissions={permissions}
              permissionView={permissionView}
            />
          ) : null}

          {tab === "performance" && performanceFailed ? (
            <div
              role="alert"
              className="rounded-2xl border border-slate-200 bg-white p-5 text-center text-sm"
            >
              <p>Couldn?t load your performance.</p>
              <button
                onClick={retryPerformance}
                className="mt-3 rounded-xl bg-blue-700 px-5 font-bold text-white"
              >
                Try again
              </button>
            </div>
          ) : tab === "performance" ? (
            <MobilePerformanceView
              data={performanceData}
              activeType={performanceType}
              onSelectType={setPerformanceType}
              busy={performanceBusy}
              onFilterRange={filterPerformanceRange}
              contributionView={
                features.contributions ? (
                  <MobileContributions request={request} />
                ) : null
              }
            />
          ) : null}

          {tab === "workspace" ? (
            <MobileWorkspaceView
              features={features}
              summary={adminSummary}
              onOpenTab={(nextTab) => setTab(nextTab)}
            />
          ) : null}

          {tab === "social" ? <MobileSocialView data={socialData} /> : null}

          {tab === "announcements" ? (
            <MobileAnnouncementsView
              canCreate={features.announcementsManage}
              items={announcements}
              busy={featureBusy}
              onCreate={createAnnouncement}
              onAction={announcementAction}
              onUpdate={updateAnnouncement}
              token={token}
            />
          ) : null}

          {tab === "music" ? (
            <MobileMusicView
              request={request}
              canManageSongs={features.manageSongs}
              canManagePlaylists={features.managePlaylists}
              canDeletePlaylists={features.deletePlaylists}
              musicEndpoint={
                features.musicDpt
                  ? "/api/mobile/admin/music"
                  : "/api/mobile/member?feature=music"
              }
              songs={songs}
              query={catalog.query}
              onSearch={findSongs}
              state={songState}
              onMore={
                songState === "failed"
                  ? () => findSongs(catalog.query, catalog.cursor)
                  : nextSong
                    ? () => findSongs(catalog.query, nextSong)
                    : undefined
              }
              busy={featureBusy}
              onCreateSong={createSong}
            />
          ) : null}

          {tab === "finance" ? (
            <MobileFinanceView
              personal={personalFinance}
              onSelectAdmin={setAdminFinanceSelected}
              showAdminFinance={features.financeDpt}
              showContributions={features.contributions}
              request={request}
            />
          ) : null}

          {tab === "forms" ? (
            <MobileFormsView
              forms={forms}
              results={formResults}
              reports={mobileReports}
              canManageForms={features.intercessionDpt}
              canCreateForms={features.intercessionCreate}
              canViewReports={features.intercessionReports}
              onCreateForm={async (payload) => {
                await request("/api/mobile/admin/forms", {
                  method: "POST",
                  body: JSON.stringify(payload),
                });
              }}
              onLoadManagedForms={async () =>
                request("/api/mobile/admin/forms")
              }
              onUpdateForm={async (payload) => {
                await request("/api/mobile/admin/forms", {
                  method: "PATCH",
                  body: JSON.stringify(payload),
                });
              }}
              onLoadFormDetail={loadFormDetail}
              onLoadSubmissionSummary={loadFormSubmissionSummary}
              onSubmitForm={submitFormInApp}
              onLoadSubmissionDetail={loadSubmissionDetail}
              onSubmittedRefresh={refreshMobileForms}
            />
          ) : null}

          {tab === "users" && features.usersDpt ? (
            <MobileUsersManagementView token={token} />
          ) : null}

          {tab === "settings" && features.settings ? (
            <MobileSettingsView
              pushStatus={pushStatus}
              pushBusy={pushBusy}
              onEnablePush={enablePush}
            />
          ) : null}

          {tab === "profile" ? (
            <ProfileView
              user={user}
              pushStatus={pushStatus}
              pushBusy={pushBusy}
              onEnablePush={enablePush}
              onDisablePush={disablePush}
              onInstall={install}
              onSignOut={signOut}
            />
          ) : null}
        </section>

        {pushPromptOpen ? (
          <PushPermissionPrompt
            busy={pushBusy}
            onEnable={async () => {
              if (await enablePush()) dismissPushPrompt();
            }}
            onClose={dismissPushPrompt}
          />
        ) : null}

        <nav
          aria-label="Main"
          className={`mobile-dock fixed inset-x-0 bottom-0 ${menuOpen ? "z-[51]" : "z-20"} mx-auto flex max-w-md justify-around border-t border-slate-200 bg-white px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2`}
        >
          <NavButton
            active={tab === "home"}
            onClick={() => navigateFromMenu("home")}
            icon={<Home />}
            label="Home"
          />
          <NavButton
            active={tab === "community"}
            onClick={() => navigateFromMenu("community")}
            icon={<MessageCircle />}
            label="Chats"
          />
          {features.forms ? (
            <NavButton
              active={tab === "forms"}
              onClick={() => navigateFromMenu("forms")}
              icon={<FileText />}
              label="Forms"
            />
          ) : null}
          <NavButton
            active={menuOpen || !["home", "community", "forms"].includes(tab)}
            onClick={() => setMenuOpen((open) => !open)}
            expanded={menuOpen}
            icon={<Menu />}
            label="More"
          />
        </nav>

        <MobileMenu
          open={menuOpen}
          activeTab={tab}
          features={features}
          pendingPermissionsCount={pendingPermissionsCount}
          onClose={closeMenu}
          onNavigate={navigateFromMenu}
          onSignOut={signOut}
        />
      </div>
    </main>
  );
}

function NavButton({
  expanded,
  active,
  onClick,
  icon,
  label,
}: {
  expanded?: boolean;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-expanded={expanded}
      aria-controls={expanded !== undefined ? "mobile-menu" : undefined}
      aria-current={active && expanded === undefined ? "page" : undefined}
      className={`grid min-h-13 flex-1 place-items-center gap-1 rounded-2xl px-2 py-1 text-xs font-semibold ${active ? "bg-blue-50 text-blue-700" : "text-slate-600"}`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function formatNoticeTimeAgo(value: string) {
  const created = new Date(value).getTime();
  const diffSeconds = Math.max(0, Math.floor((Date.now() - created) / 1000));
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
  }).format(new Date(value));
}

function NoticeIcon({ type }: { type?: string }) {
  const normalized = (type ?? "").toLowerCase();
  if (normalized === "announcement") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-100 text-blue-600">
        <Megaphone className="size-4" />
      </span>
    );
  }
  if (normalized === "form") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-purple-100 text-purple-600">
        <ClipboardList className="size-4" />
      </span>
    );
  }
  if (normalized === "pending_user") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-600">
        <UserCheck className="size-4" />
      </span>
    );
  }
  if (normalized === "permission") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-600">
        <Gavel className="size-4" />
      </span>
    );
  }
  if (normalized.includes("expense")) {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-600">
        <HandCoins className="size-4" />
      </span>
    );
  }
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-100 text-blue-600">
      <Bell className="size-4" />
    </span>
  );
}

function HomeView({
  user,
  features,
  performanceData,
  performanceFailed,
  pendingPermissionsCount,
  notices,
  olderUnread,
  notificationsOpen,
  notificationsBusy,
  noticeError,
  onToggleNotifications,
  onCloseNotifications,
  onOpenNotice,
  onMarkNoticeRead,
  onMarkAllNoticesRead,
  onMenu,
  onNavigate,
  onOpenPerformance,
}: {
  user: MobileUser;
  features: ReturnType<typeof mobileVisibleFeatures>;
  performanceData: MobilePerformanceData | null;
  performanceFailed: boolean;
  pendingPermissionsCount: number;
  notices: Notice[];
  olderUnread: number;
  notificationsOpen: boolean;
  notificationsBusy: boolean;
  noticeError: string;
  onToggleNotifications: () => void;
  onCloseNotifications: () => void;
  onOpenNotice: (notice: Notice) => void;
  onMarkNoticeRead: (id: number) => void;
  onMarkAllNoticesRead: () => void;
  onMenu: () => void;
  onNavigate: (tab: Tab) => void;
  onOpenPerformance: (type?: MobilePerformanceType) => void;
}) {
  const quickActions = [
    features.forms
      ? { icon: <FileText />, label: "Forms", click: () => onNavigate("forms") }
      : null,
    features.playlists || features.musicDpt || features.managePlaylists
      ? { icon: <Music />, label: "Music", click: () => onNavigate("music") }
      : null,
    features.permission
      ? {
          icon: <ClipboardList />,
          label:
            features.disciplineDpt && pendingPermissionsCount > 0
              ? `Permission (${pendingPermissionsCount})`
              : "Permission",
          click: () => onNavigate("permission"),
        }
      : null,
    features.disciplineDpt
      ? {
          icon: <Gavel />,
          label: "Discipline",
          click: () => onNavigate("discipline"),
        }
      : null,
    features.family || features.socialDpt
      ? {
          icon: <UserRound />,
          label: "Social",
          click: () => onNavigate("social"),
        }
      : null,
    features.contributions || features.financeDpt
      ? {
          icon: <HandCoins />,
          label: features.financeDpt ? "Finance" : "Contribution",
          click: () => onNavigate("finance"),
        }
      : null,
    features.announcements || features.announcementsManage
      ? {
          icon: <Bell />,
          label: "Announcements",
          click: () => onNavigate("announcements"),
        }
      : null,
    features.bible
      ? {
          icon: <BookOpen />,
          label: "Bible",
          click: () => onNavigate("bible"),
        }
      : null,
    features.usersDpt
      ? {
          icon: <UserCheck />,
          label: "User Management",
          click: () => onNavigate("users"),
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  const [preview, setPreview] = useState<Notice | null>(null);
  const unreadNotices = notices.filter((notice) => !notice.read);
  const unreadCount = olderUnread + unreadNotices.length;
  function showNotifications(notice?: Notice) {
    const selected = notice ?? (unreadCount === 1 ? unreadNotices[0] : null);
    setPreview(selected);
    if (selected) onMarkNoticeRead(selected.id);
    onToggleNotifications();
  }

  return (
    <article className="relative min-h-full bg-[#f3f6ff] pb-6">
      {notificationsOpen ? (
        <button
          type="button"
          aria-label="Close notifications"
          onClick={onCloseNotifications}
          className="fixed inset-0 z-30 bg-slate-950/20"
        />
      ) : null}

      <header className="relative z-40 h-[117px] rounded-b-[28px] bg-[linear-gradient(105deg,#052e80d9,#0a61c3ba),url('/uploads/landing/1783755893911-b844c185-1e49-4933-b081-46539e658cae-cgoerqtlcynywc93sxd0.jpg')] bg-cover bg-center px-[18px] pt-4 text-white">
        <div className="flex items-center gap-3">
          <button
            onClick={onMenu}
            className="text-white"
            aria-label="Open menu"
          >
            <Menu className="size-6" />
          </button>
          <Image
            src="/reverence-landingpage.png"
            alt="Reverence Worship Team"
            width={144}
            height={48}
            className="h-12 w-36 object-contain object-left"
          />
          <button
            type="button"
            onClick={() =>
              notificationsOpen ? onCloseNotifications() : showNotifications()
            }
            className="relative ml-auto rounded-full p-1 text-white transition hover:bg-white/15"
            aria-label={
              unreadCount
                ? `Notifications, ${unreadCount} unread`
                : `Notifications, ${notices.length} recent, none unread`
            }
            aria-expanded={notificationsOpen}
          >
            <Bell className="size-5" />
            {unreadCount > 0 ? (
              <i className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold not-italic leading-none text-white ring-2 ring-[#07449c]">
                {unreadCount > 9 ? "9+" : unreadCount}
              </i>
            ) : null}
          </button>
          <button
            onClick={() => onNavigate("profile")}
            className="grid size-8 place-items-center rounded-full border-2 border-white/60 bg-amber-200 text-[10px] font-bold text-amber-900"
          >
            {user.name.slice(0, 2).toUpperCase()}
          </button>
        </div>

        {notificationsOpen ? (
          <div className="absolute inset-x-3 top-[70px] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Notifications
                </h3>
                {unreadCount > 0 ? (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                    {unreadCount} new
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCloseNotifications}
                  aria-label="Close notifications"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-1">
              <span
                role="status"
                className="text-xs font-medium text-slate-600"
              >
                {notificationsBusy
                  ? "Saving…"
                  : unreadCount
                    ? ""
                    : notices.length
                      ? "All read"
                      : ""}
              </span>
              <button
                type="button"
                disabled={notificationsBusy || !unreadCount}
                onClick={onMarkAllNoticesRead}
                className="min-h-10 text-xs font-semibold text-blue-700 hover:underline disabled:opacity-50"
              >
                Mark all as read
              </button>
            </div>
            {noticeError ? (
              <p role="alert" className="px-4 py-2 text-xs text-red-700">
                {noticeError}
              </p>
            ) : null}
            <div className="max-h-[min(20rem,calc(100dvh-16rem))] overflow-y-auto overscroll-contain divide-y divide-slate-100">
              {preview ? (
                <button
                  type="button"
                  className="block w-full px-4 py-3 text-left"
                  onClick={() => onOpenNotice({ ...preview, read: true })}
                >
                  <b className="block text-sm text-blue-950">{preview.title}</b>
                  <span className="mt-1 block whitespace-pre-wrap break-words text-xs leading-5 text-slate-700">
                    {preview.message}
                  </span>
                </button>
              ) : null}
              {unreadNotices.length ? (
                unreadNotices.map((notice) => (
                  <div
                    key={notice.id}
                    className="relative flex items-start gap-3 bg-blue-50/70 px-4 py-3 transition"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenNotice(notice)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <NoticeIcon type={notice.type} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-slate-900">
                          {notice.title}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-[11px] leading-4 text-slate-600">
                          {notice.message}
                        </span>
                        <span className="mt-1 block text-[10px] font-medium text-slate-400">
                          {formatNoticeTimeAgo(notice.created_at)}
                        </span>
                      </span>
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-600" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMarkNoticeRead(notice.id)}
                      aria-label={`Mark ${notice.title} as read`}
                      title="Mark as read"
                      className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))
              ) : preview ? null : (
                <div className="px-5 py-8 text-center text-slate-400">
                  <Bell className="mx-auto mb-2 size-7 opacity-50" />
                  <p className="text-xs font-medium">
                    {olderUnread
                      ? "Only older unread notifications remain"
                      : "No unread notifications"}
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-center">
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    features.announcements || features.announcementsManage
                      ? "announcements"
                      : "profile",
                  )
                }
                className="text-xs font-bold text-blue-600 hover:text-blue-800"
              >
                {features.announcements || features.announcementsManage
                  ? "View all announcements"
                  : "Notification settings"}
              </button>
            </div>
          </div>
        ) : null}
      </header>

      <RollingNotification notices={unreadNotices} onOpen={showNotifications} />

      <main className="flow-root px-[13px]">
        {features.performance ? (
          <section className="mt-3 rounded-[15px] bg-white p-3 shadow-sm ring-1 ring-blue-950/5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-bold">
                <span className="mr-1 text-blue-600">◫</span>
                My Performance
              </h2>
              <button
                type="button"
                onClick={() => onOpenPerformance("attendance")}
                className="inline-flex items-center gap-0.5 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-bold text-blue-800"
              >
                View details <ChevronRight className="size-3" />
              </button>
            </div>
            {!performanceData ? (
              <p role="status" className="mt-3 text-xs text-slate-600">
                {performanceFailed
                  ? "Scores unavailable. Open details to retry."
                  : "Loading scores?"}
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-y-3 min-[360px]:grid-cols-4">
                {(
                  [
                    {
                      type: "attendance",
                      value: `${performanceData?.metrics.attendance.rate ?? 0}%`,
                      label: "Attendance",
                      sub: performanceData
                        ? `${performanceData.metrics.attendance.present}/${performanceData.metrics.attendance.total}`
                        : "—",
                      style: "border-blue-200 text-blue-700",
                    },
                    {
                      type: "communication",
                      value: `${performanceData?.metrics.communication.rate ?? 0}%`,
                      label: "Comm.",
                      sub: performanceData
                        ? `${performanceData.metrics.communication.communicated}/${performanceData.metrics.communication.total}`
                        : "—",
                      style: "border-emerald-200 text-emerald-700",
                    },
                    {
                      type: "discipline",
                      value: `${performanceData?.metrics.discipline.rate ?? 0}%`,
                      label: "Discipline",
                      sub: performanceData
                        ? `${performanceData.metrics.discipline.good}/${performanceData.metrics.discipline.total}`
                        : "—",
                      style: "border-violet-200 text-violet-700",
                    },
                    {
                      type: "contribution",
                      value: `${performanceData?.metrics.contribution.rate ?? 0}%`,
                      label: "Contribution",
                      sub: performanceData?.range_label ? "Period" : "—",
                      style: "border-amber-200 text-amber-700",
                    },
                  ] as const
                ).map((metric) => (
                  <button
                    key={metric.type}
                    type="button"
                    onClick={() => onOpenPerformance(metric.type)}
                    className="grid place-items-center border-r border-slate-100 last:border-0"
                  >
                    <span
                      className={`grid size-11 place-items-center rounded-full border-[5px] text-[10px] font-extrabold ${metric.style}`}
                    >
                      {metric.value}
                    </span>
                    <b className="mt-1 text-[10px] text-slate-700">
                      {metric.label}
                    </b>
                    <small className="text-[10px] text-slate-500">
                      {metric.sub}
                    </small>
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {quickActions.length ? (
          <section className="mt-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-blue-950/5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-bold">
                <span className="mr-1 text-blue-600">✦</span>
                Quick Actions
              </h2>
              <button
                onClick={onMenu}
                className="text-[10px] font-bold text-blue-700"
              >
                See More →
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-x-1 gap-y-4 min-[360px]:grid-cols-3">
              {quickActions.map((action) => (
                <button
                  key={action.label}
                  onClick={action.click}
                  className="grid place-items-center text-center"
                >
                  <span className="grid size-13 place-items-center rounded-2xl bg-blue-50 text-blue-700 ring-1 ring-blue-100">
                    {action.icon}
                  </span>
                  <b className="mt-2 text-[11px] font-semibold text-slate-700">
                    {action.label}
                  </b>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </main>
    </article>
  );
}

function RollingNotification({
  notices,
  onOpen,
}: {
  notices: Notice[];
  onOpen: (notice: Notice) => void;
}) {
  const [index, setIndex] = useState(0);
  const items = notices.slice(0, 5);
  const activeIndex = items.length ? index % items.length : 0;

  useEffect(() => {
    if (items.length < 2) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % items.length),
      5000,
    );
    return () => window.clearInterval(timer);
  }, [items.length]);

  const notice = items[activeIndex];
  if (!notice) return null;

  return (
    <button
      onClick={() => onOpen(notice)}
      type="button"
      className="relative -mt-[28px] block w-full rounded-b-[28px] bg-white px-[18px] pt-[40px] pb-3 text-left shadow-[0_5px_16px_rgba(15,52,120,0.09)] transition-colors active:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <span className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200">
          <Bell className="size-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <small className="block text-[9px] font-bold tracking-[.9px] text-amber-800">
            NOTIFICATION
          </small>
          <b className="block truncate text-[13px] text-blue-950">
            {notice.title}
          </b>
          <em className="mt-0.5 block truncate text-[11px] not-italic text-slate-600">
            {notice.message}
          </em>
        </span>
        <ChevronRight className="size-4 text-blue-800" />
      </span>
      {items.length > 1 ? (
        <span className="mt-2 flex justify-center gap-1">
          {items.map((item, itemIndex) => (
            <i
              key={item.id}
              className={`block h-1.5 rounded-full ${itemIndex === activeIndex ? "w-3 bg-amber-400" : "w-1.5 bg-slate-200"}`}
            />
          ))}
        </span>
      ) : null}
    </button>
  );
}

function PushPermissionPrompt({
  busy,
  onEnable,
  onClose,
}: {
  busy: boolean;
  onEnable: () => Promise<void>;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[60] mx-auto grid max-w-md place-items-end bg-slate-950/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="push-prompt-title"
    >
      <section className="w-full rounded-3xl bg-white p-5 shadow-2xl">
        <span className="grid size-12 place-items-center rounded-2xl bg-blue-100 text-blue-700">
          <Bell className="size-6" />
        </span>
        <h2
          id="push-prompt-title"
          className="mt-4 text-lg font-extrabold text-slate-900"
        >
          Stay connected
        </h2>
        <p className="mt-1.5 text-sm leading-6 text-slate-600">
          Enable notifications to receive chat messages, permission updates, and
          announcements even when the app is closed.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onEnable()}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-bold text-white disabled:opacity-60"
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Bell className="size-4" />
          )}{" "}
          Enable notifications
        </button>
      </section>
    </div>
  );
}

function MobileMenu({
  open,
  activeTab,
  features,
  pendingPermissionsCount,
  onClose,
  onNavigate,
  onSignOut,
}: {
  open: boolean;
  activeTab: Tab;
  features: ReturnType<typeof mobileVisibleFeatures>;
  pendingPermissionsCount: number;
  onClose: () => void;
  onNavigate: (tab: Tab) => void;
  onSignOut: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    const focused = document.activeElement;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    document.body.style.overflow = "hidden";
    document
      .querySelector<HTMLButtonElement>("#mobile-menu button")
      ?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previous;
      if (focused instanceof HTMLElement)
        focused.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  type Entry = {
    label: string;
    icon: React.ReactNode;
    badge?: number;
  } & ({ tab: Tab } | { href: string });

  const entries: Entry[] = [
    { label: "Dashboard", icon: <Gauge />, tab: "home" },
  ];
  if (features.performance)
    entries.push({
      label: "My Performance",
      icon: <BarChart3 />,
      tab: "performance",
    });
  if (features.contributions && !features.financeDpt)
    entries.push({
      label: "My Contribution",
      icon: <HandCoins />,
      tab: "finance",
    });
  if (features.family && !features.socialDpt)
    entries.push({ label: "My Family", icon: <Home />, tab: "social" });
  if (features.bible)
    entries.push({ label: "Bible", icon: <BookOpen />, tab: "bible" });
  if (features.forms && !features.intercessionDpt)
    entries.push({ label: "Forms", icon: <FileText />, tab: "forms" });
  if ((features.playlists || features.managePlaylists) && !features.musicDpt)
    entries.push({
      label: "Playlists & Songs",
      icon: <ListMusic />,
      tab: "music",
    });
  if (features.announcements || features.announcementsManage)
    entries.push({
      label: "Announcements",
      icon: <Megaphone />,
      tab: "announcements",
    });
  entries.push({
    label: "Chat",
    icon: <MessageCircle />,
    tab: "community",
  });
  if (features.permission)
    entries.push({
      label: "Permission",
      icon: <MailOpen />,
      tab: "permission",
      badge: features.disciplineDpt ? pendingPermissionsCount : undefined,
    });
  if (features.parent)
    entries.push({
      label: "Parent",
      icon: <UserCheck />,
      href: "/admin/parent",
    });
  if (features.usersDpt)
    entries.push({ label: "User Management", icon: <Users />, tab: "users" });
  if (features.musicDpt)
    entries.push({
      label: "Music",
      icon: <Music />,
      tab: "music",
    });
  if (features.intercessionDpt)
    entries.push({
      label: "Spiritual DPT",
      icon: <HandCoins />,
      tab: "forms",
    });
  if (features.socialDpt)
    entries.push({
      label: "Social DPT",
      icon: <ClipboardList />,
      tab: "social",
    });
  if (features.disciplineDpt)
    entries.push({
      label: "Discipline DPT",
      icon: <Gavel />,
      tab: "discipline",
    });
  if (features.financeDpt)
    entries.push({
      label: "Financial DPT",
      icon: <BarChart3 />,
      tab: "finance",
    });
  if (features.settings)
    entries.push({ label: "Settings", icon: <UserRound />, tab: "settings" });
  entries.push({ label: "My profile", icon: <UserRound />, tab: "profile" });

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[45] bg-black/35" onClick={onClose} />
      )}
      <aside
        id="mobile-menu"
        inert={!open}
        aria-label="Navigation menu"
        className={`admin-sidebar mobile-menu-sheet mx-auto max-w-md ${open ? "open" : ""}`}
      >
        <div className="flex shrink-0 items-center gap-3 bg-linear-to-r from-blue-700 to-blue-600 px-4 py-4 text-white">
          <Image
            src="/logo.png"
            alt=""
            width={42}
            height={42}
            className="h-10 w-auto object-contain"
          />
          <h2 className="font-bold">
            Reverence
            <br />
            Worship Team
          </h2>
        </div>
        <nav className="admin-sidebar-nav space-y-1 overflow-y-auto overscroll-contain px-3 py-3">
          {entries.map((entry) =>
            "href" in entry ? (
              <a key={entry.href} href={entry.href} className="admin-nav-item">
                {entry.icon}
                <span>{entry.label}</span>
              </a>
            ) : (
              <button
                key={entry.tab}
                onClick={() => onNavigate(entry.tab)}
                aria-current={entry.tab === activeTab ? "page" : undefined}
                className={`admin-nav-item w-full text-left ${entry.tab === activeTab ? "active" : ""}`}
              >
                {entry.icon}
                <span className="flex-1">{entry.label}</span>
                {entry.badge ? (
                  <b className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800">
                    {entry.badge}
                  </b>
                ) : null}
              </button>
            ),
          )}
          <div className="my-2 border-t border-slate-100" />
          <button
            onClick={onSignOut}
            className="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 text-xs font-medium text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        </nav>
      </aside>
    </>
  );
}

function CommunityView({
  userId,
  isAdmin,
  token,
  posts,
  onReadMessages,
  targetMessageId,
  onTargetMessageShown,
  canPost,
  loadEarlier,
  loadingEarlier,
  text,
  busy,
  file,
  onFile,
  onText,
  onSubmit,
  replyTo,
  editing,
  onReply,
  onEdit,
  onCancelEdit,
  onAction,
}: {
  userId: number;
  isAdmin: boolean;
  token: string | null;
  posts: Post[];
  onReadMessages: (messageIds: number[]) => Promise<void>;
  targetMessageId: number | null;
  onTargetMessageShown: () => void;
  canPost: boolean;
  loadEarlier?: () => void;
  loadingEarlier: boolean;
  text: string;
  busy: boolean;
  file: File | null;
  onFile: (file: File | null) => void;
  onText: (value: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  replyTo: Post | null;
  editing: Post | null;
  onReply: (post: Post | null) => void;
  onEdit: (post: Post) => void;
  onCancelEdit: () => void;
  onAction: (action: Record<string, unknown>) => void;
}) {
  const newestId = posts[0]?.id;
  const [openActionId, setOpenActionId] = useState<number | null>(null);
  const [actionMenuPosition, setActionMenuPosition] = useState<{
    left: number;
    top: number;
    maxHeight: number;
  } | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<number, string>>({});
  const [swipePreview, setSwipePreview] = useState<{
    postId: number;
    offset: number;
  } | null>(null);
  const [copyStatus, setCopyStatus] = useState<{
    postId: number;
    status: "copied" | "failed";
  } | null>(null);
  const handledTargetPostId = useRef<number | null>(null);
  const readMessageIds = useRef(new Set<number>());
  const messageGesture = useRef<MessageGesture | null>(null);
  const swipedPostId = useRef<number | null>(null);
  const targetMessageLoaded = Boolean(
    targetMessageId && posts.some((post) => post.id === targetMessageId),
  );

  function openMessageActions(postId: number, rect: DOMRect) {
    const width = 176;
    const menuHeight = Math.min(240, window.innerHeight - 32);
    const availableBelow = Math.max(0, window.innerHeight - rect.bottom - 144);
    const availableAbove = Math.max(0, rect.top - 8);
    const openAbove =
      availableBelow < menuHeight && availableAbove > availableBelow;
    const available = openAbove ? availableAbove : availableBelow;
    const maxHeight = Math.max(120, Math.min(menuHeight, available));
    const top = openAbove
      ? Math.max(8, rect.top - maxHeight - 4)
      : Math.min(window.innerHeight - maxHeight - 8, rect.bottom + 4);

    setActionMenuPosition({
      left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
      top,
      maxHeight,
    });
    setOpenActionId(postId);
  }

  function startMessageGesture(
    event: ReactPointerEvent<HTMLElement>,
    postId: number,
  ) {
    if (
      !event.isPrimary ||
      event.pointerType === "mouse" ||
      (event.target instanceof Element &&
        event.target.closest("button, a, input, textarea, select, summary"))
    ) {
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const gesture: MessageGesture = {
      postId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      horizontal: false,
      longPress: false,
      timer: null,
    };
    gesture.timer = window.setTimeout(() => {
      if (messageGesture.current !== gesture || gesture.horizontal) return;
      gesture.longPress = true;
      openMessageActions(postId, rect);
    }, 500);
    messageGesture.current = gesture;
  }

  function moveMessageGesture(
    event: ReactPointerEvent<HTMLElement>,
    postId: number,
  ) {
    const gesture = messageGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - gesture.startX;
    const deltaY = Math.abs(event.clientY - gesture.startY);
    if (!gesture.horizontal) {
      if (Math.max(Math.abs(deltaX), deltaY) < 10) return;
      if (deltaX >= 0 || -deltaX <= deltaY * 1.4) {
        if (gesture.timer !== null) window.clearTimeout(gesture.timer);
        messageGesture.current = null;
        return;
      }

      gesture.horizontal = true;
      if (gesture.timer !== null) window.clearTimeout(gesture.timer);
      setOpenActionId(null);
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    setSwipePreview({
      postId,
      offset: Math.max(-72, Math.min(0, deltaX)),
    });
  }

  function finishMessageGesture(
    event: ReactPointerEvent<HTMLElement>,
    post?: Post,
  ) {
    const gesture = messageGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    messageGesture.current = null;
    if (gesture.timer !== null) window.clearTimeout(gesture.timer);
    setSwipePreview(null);

    const deltaX = event.clientX - gesture.startX;
    const deltaY = Math.abs(event.clientY - gesture.startY);
    if (
      !post ||
      gesture.longPress ||
      !gesture.horizontal ||
      deltaX > -70 ||
      -deltaX <= deltaY * 1.4
    ) {
      return;
    }

    swipedPostId.current = post.id;
    window.setTimeout(() => {
      if (swipedPostId.current === post.id) swipedPostId.current = null;
    }, 0);
    setOpenActionId(null);
    onReply(post);
  }

  async function copyPost(post: Post) {
    try {
      await navigator.clipboard.writeText(post.body);
      setCopyStatus({ postId: post.id, status: "copied" });
    } catch (error) {
      console.error("Mobile community message copy failed.", error);
      setCopyStatus({ postId: post.id, status: "failed" });
    }
  }

  useEffect(() => {
    if (!copyStatus) return;
    const timeout = window.setTimeout(() => setCopyStatus(null), 1800);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);

  useEffect(
    () => () => {
      const timer = messageGesture.current?.timer;
      if (timer !== null && timer !== undefined) window.clearTimeout(timer);
    },
    [],
  );

  useEffect(() => {
    if (!("IntersectionObserver" in window) || posts.length === 0) return;
    const elements = new Map<Element, number>();
    const pendingMessageIds = new Set<number>();
    let requestInProgress = false;
    let flushTimer: number | null = null;

    const flush = () => {
      flushTimer = null;
      if (requestInProgress || pendingMessageIds.size === 0) return;
      requestInProgress = true;
      const messageIds = [...pendingMessageIds];
      pendingMessageIds.clear();
      messageIds.forEach((id) => readMessageIds.current.add(id));

      void onReadMessages(messageIds)
        .catch((error) => {
          messageIds.forEach((id) => readMessageIds.current.delete(id));
          console.error("Could not mark visible community messages as read.", error);
        })
        .finally(() => {
          requestInProgress = false;
          if (pendingMessageIds.size && flushTimer === null) {
            flushTimer = window.setTimeout(flush, 200);
          }
        });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const messageId = elements.get(entry.target);
          if (
            !entry.isIntersecting ||
            entry.intersectionRatio < 0.1 ||
            messageId === undefined ||
            readMessageIds.current.has(messageId)
          ) {
            return;
          }
          pendingMessageIds.add(messageId);
        });
        if (pendingMessageIds.size && flushTimer === null && !requestInProgress) {
          flushTimer = window.setTimeout(flush, 200);
        }
      },
      { threshold: [0, 0.1] },
    );

    posts.forEach((post) => {
      const element = document.getElementById(
        `mobile-community-message-${post.id}`,
      );
      if (!element) return;
      elements.set(element, post.id);
      observer.observe(element);
    });

    return () => {
      observer.disconnect();
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      if (pendingMessageIds.size) flush();
    };
  }, [onReadMessages, posts]);

  useEffect(() => {
    if (targetMessageId) return;
    window.scrollTo({
      top: newestId ? document.body.scrollHeight : 0,
      behavior: "instant",
    });
  }, [newestId, targetMessageId]);

  useEffect(() => {
    if (
      !targetMessageId ||
      !targetMessageLoaded ||
      handledTargetPostId.current === targetMessageId
    ) {
      return;
    }
    const target = document.getElementById(
      `mobile-community-message-${targetMessageId}`,
    );
    if (!target) return;

    handledTargetPostId.current = targetMessageId;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    const highlightClasses = [
      "rounded-2xl",
      "ring-2",
      "ring-amber-400",
      "ring-offset-4",
    ];
    target.classList.add(...highlightClasses);
    onTargetMessageShown();
    const timeout = window.setTimeout(
      () => target.classList.remove(...highlightClasses),
      3000,
    );
    return () => {
      window.clearTimeout(timeout);
      target.classList.remove(...highlightClasses);
    };
  }, [onTargetMessageShown, targetMessageId, targetMessageLoaded]);

  useEffect(() => {
    let active = true;
    const created: string[] = [];
    const attachments = posts.filter((post) => post.attachment?.image_type);
    if (!token || !attachments.length) return;
    Promise.all(
      attachments.map(async (post) => {
        try {
          const response = await fetch(
            `/api/mobile/community/attachment/${post.id}?preview=1`,
            { headers: { Authorization: `Bearer ${token}` } },
          );
          if (!response.ok) return null;
          const url = URL.createObjectURL(await response.blob());
          created.push(url);
          return [post.id, url] as const;
        } catch {
          return null;
        }
      }),
    ).then((entries) => {
      if (active)
        setImageUrls(
          Object.fromEntries(
            entries.filter((entry): entry is readonly [number, string] =>
              Boolean(entry),
            ),
          ),
        );
    });
    return () => {
      active = false;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [posts, token]);

  return (
    <div className={canPost ? "pb-20" : ""}>
      <p className="mb-5 text-[11px] text-slate-500">
        Messages are shared with the Reverence family.
      </p>
      {loadEarlier ? (
        <button
          onClick={loadEarlier}
          disabled={loadingEarlier}
          className="mb-4 w-full rounded-xl border border-blue-100 bg-white text-xs font-bold text-blue-700"
        >
          {loadingEarlier ? "Loading?" : "Earlier messages"}
        </button>
      ) : null}
      <div className="grid gap-3">
        {[...posts].reverse().map((post) => {
          const mine = post.author_id === userId;
          return (
            <article
              key={post.id}
              id={`mobile-community-message-${post.id}`}
              className={`group relative flex gap-2 touch-pan-y touch-pinch-zoom ${mine ? "flex-row-reverse" : ""}`}
              onPointerDown={(event) => startMessageGesture(event, post.id)}
              onPointerMove={(event) => moveMessageGesture(event, post.id)}
              onPointerUp={(event) => finishMessageGesture(event, post)}
              onPointerCancel={(event) => finishMessageGesture(event)}
              onLostPointerCapture={(event) => {
                if (event.target === event.currentTarget)
                  finishMessageGesture(event);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                const gesture = messageGesture.current;
                if (gesture?.postId === post.id) {
                  gesture.longPress = true;
                  if (gesture.timer !== null) window.clearTimeout(gesture.timer);
                }
                openMessageActions(
                  post.id,
                  event.currentTarget.getBoundingClientRect(),
                );
              }}
              onClickCapture={(event) => {
                if (swipedPostId.current === post.id) {
                  swipedPostId.current = null;
                  event.preventDefault();
                  event.stopPropagation();
                }
              }}
              onMouseLeave={() =>
                setOpenActionId((current) =>
                  current === post.id ? null : current,
                )
              }
            >
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                  mine
                    ? "bg-blue-100 text-blue-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {post.author.slice(0, 2).toUpperCase()}
              </span>
              <div
                className={`relative max-w-[78%] ${mine ? "items-end" : "items-start"}`}
                style={{
                  translate:
                    swipePreview?.postId === post.id
                      ? `${swipePreview.offset}px 0`
                      : undefined,
                  transition:
                    swipePreview?.postId === post.id
                      ? "none"
                      : "translate 160ms ease-out",
                }}
              >
                <div
                  className={`mb-1 text-[10px] font-semibold ${mine ? "text-right text-blue-700" : "text-slate-600"}`}
                >
                  <div
                    className={`hidden mb-1 flex-wrap gap-1 text-[10px] ${mine ? "justify-end" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => onReply(post)}
                      className="rounded-full bg-white/80 px-2 py-1 text-slate-600"
                    >
                      Reply
                    </button>
                    {mine ? (
                      <button
                        type="button"
                        onClick={() => onEdit(post)}
                        className="rounded-full bg-white/80 px-2 py-1 text-slate-600"
                      >
                        Edit
                      </button>
                    ) : null}
                    {mine ? (
                      <button
                        type="button"
                        onClick={() =>
                          onAction({ action: "delete", post_id: post.id })
                        }
                        className="rounded-full bg-white/80 px-2 py-1 text-rose-600"
                      >
                        Delete
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() =>
                        onAction({ action: "pin", post_id: post.id })
                      }
                      className="rounded-full bg-white/80 px-2 py-1 text-slate-600"
                    >
                      Pin
                    </button>
                    {(["👍", "❤️", "😂"] as const).map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() =>
                          onAction({
                            action: "react",
                            post_id: post.id,
                            kind: emoji,
                          })
                        }
                        className="rounded-full bg-white/80 px-1.5 py-1"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                  {post.reply_to ? (
                    <div className="mb-1 rounded bg-white/60 px-2 py-1 text-[10px] text-slate-600">
                      Replying to {post.reply_to.author}: {post.reply_to.body}
                    </div>
                  ) : null}
                  {mine ? "You" : post.author}
                </div>
                <div
                  className={`rounded-2xl px-3 py-2.5 text-[12px] leading-5 shadow-sm ${
                    mine
                      ? "rounded-tr-sm bg-blue-600 text-white"
                      : "rounded-tl-sm bg-slate-100 text-slate-700"
                  }`}
                >
                  {post.attachment?.image_type && imageUrls[post.id] ? (
                    <a
                      href={imageUrls[post.id]}
                      target="_blank"
                      rel="noreferrer"
                      className="mb-1 block"
                    >
                      <img
                        src={imageUrls[post.id]}
                        alt={post.attachment.name}
                        className="max-h-64 max-w-full rounded-lg object-contain"
                      />
                    </a>
                  ) : null}
                  <p className="whitespace-pre-wrap wrap-anywhere">
                    {post.body}
                  </p>
                </div>
                <time className="mt-1 block text-[9px] text-slate-400">
                  {new Intl.DateTimeFormat("en", {
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(post.created_at))}
                </time>
                {post.reactions ? (
                  <span className="text-[10px] text-slate-500">
                    {post.reactions} reaction{post.reactions === 1 ? "" : "s"}
                  </span>
                ) : null}
                <div
                  className={`absolute -right-3 top-0 z-10 transition-opacity ${openActionId === post.id ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"}`}
                >
                  <button
                    type="button"
                    onClick={(event) => {
                      if (openActionId === post.id) {
                        setOpenActionId(null);
                        return;
                      }
                      openMessageActions(
                        post.id,
                        event.currentTarget.getBoundingClientRect(),
                      );
                    }}
                    className="grid size-7 place-items-center rounded-md border-0 bg-transparent text-slate-500 shadow-none hover:bg-slate-100"
                    aria-label="Message actions"
                  >
                    <ChevronDown className="size-4" />
                  </button>
                  {openActionId === post.id ? (
                      <div
                        className="fixed z-50 grid w-44 gap-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-lg"
                        style={actionMenuPosition ?? undefined}
                        role="group"
                        aria-label="Message actions"
                      >
                      <button
                        type="button"
                        onClick={() => {
                          onReply(post);
                          setOpenActionId(null);
                        }}
                        className="rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                      >
                        Reply
                      </button>
                      <div className="flex gap-1 px-2 py-1">
                        {(["👍", "❤️", "😂"] as const).map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onAction({
                                action: "react",
                                post_id: post.id,
                                kind: emoji,
                              });
                              setOpenActionId(null);
                            }}
                            className="rounded-md p-1.5 hover:bg-slate-100"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      {post.body ? (
                        <button
                          type="button"
                          onClick={() => void copyPost(post)}
                          className="rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                        >
                          <Copy className="mr-2 inline size-3.5" />
                          {copyStatus?.postId === post.id
                            ? copyStatus.status === "copied"
                              ? "Copied"
                              : "Copy failed"
                            : "Copy"}
                        </button>
                      ) : null}
                      {mine ? (
                        <button
                          type="button"
                          onClick={() => {
                            onEdit(post);
                            setOpenActionId(null);
                          }}
                          className="rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                        >
                          Edit
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={!mine && !isAdmin}
                        onClick={() => {
                          onAction({ action: "delete", post_id: post.id });
                          setOpenActionId(null);
                        }}
                        className="rounded-lg px-3 py-2 text-left text-rose-600 hover:bg-rose-50 disabled:hidden"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onAction({ action: "pin", post_id: post.id });
                          setOpenActionId(null);
                        }}
                        className="rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                      >
                        Pin
                      </button>
                    </div>
                  ) : null}
                </div>
                <div
                  className={`hidden mt-1 flex-wrap gap-1 text-[10px] ${mine ? "justify-end" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => onReply(post)}
                    className="rounded-full bg-slate-100 px-2 py-1 text-slate-600"
                  >
                    Reply
                  </button>
                  {mine ? (
                    <button
                      type="button"
                      onClick={() => onEdit(post)}
                      className="rounded-full bg-slate-100 px-2 py-1 text-slate-600"
                    >
                      Edit
                    </button>
                  ) : null}
                  {mine ? (
                    <button
                      type="button"
                      onClick={() =>
                        onAction({ action: "delete", post_id: post.id })
                      }
                      className="rounded-full bg-rose-50 px-2 py-1 text-rose-600"
                    >
                      Delete
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ action: "pin", post_id: post.id })
                    }
                    className="rounded-full bg-slate-100 px-2 py-1 text-slate-600"
                  >
                    Pin
                  </button>
                  {(["👍", "❤️", "😂"] as const).map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() =>
                        onAction({
                          action: "react",
                          post_id: post.id,
                          kind: emoji,
                        })
                      }
                      className="rounded-full bg-slate-100 px-1.5 py-1"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
              {swipePreview?.postId === post.id &&
              swipePreview.offset < -10 ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-blue-600"
                  style={{
                    opacity: Math.min(1, Math.abs(swipePreview.offset) / 48),
                  }}
                >
                  <CornerUpLeft className="size-5" />
                </span>
              ) : null}
            </article>
          );
        })}
        {!posts.length ? (
          <p className="text-center text-sm text-slate-500">No messages yet.</p>
        ) : null}
      </div>
      {canPost ? (
        <form
          onSubmit={onSubmit}
          className="fixed inset-x-0 bottom-[var(--dock-height)] z-10 mx-auto flex max-w-md gap-2 border-t border-slate-100 bg-white px-4 py-3"
        >
          {replyTo || editing ? (
            <div className="absolute bottom-full left-4 right-4 mb-1 flex items-center justify-between rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
              <span>
                {editing ? "Editing message" : `Replying to ${replyTo?.author}`}
              </span>
              <button
                type="button"
                onClick={editing ? onCancelEdit : () => onReply(null)}
                className="font-bold"
              >
                ×
              </button>
            </div>
          ) : null}
          {file ? (
            <div className="absolute bottom-full left-4 right-4 mb-1 flex items-center justify-between rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800 shadow-sm">
              <span className="min-w-0 truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => onFile(null)}
                className="ml-2 font-bold"
                aria-label="Remove image"
              >
                ×
              </button>
            </div>
          ) : null}
          <label
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
            aria-label="Attach image"
          >
            <Paperclip className="size-4" />
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="sr-only"
              onChange={(event) => onFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <input
            value={text}
            onChange={(event) => onText(event.target.value)}
            maxLength={4000}
            placeholder="Write a message…"
            className="min-w-0 flex-1 rounded-full bg-slate-100 px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-200"
          />
          <button
            disabled={busy}
            className="grid size-10 place-items-center rounded-full bg-blue-600 text-white disabled:opacity-50"
            aria-label="Send message"
          >
            <Send className="size-4" />
          </button>
        </form>
      ) : (
        <p className="mt-4 text-center text-xs text-slate-500">
          Chat is read-only.
        </p>
      )}
    </div>
  );
}

function ProfileView({
  user,
  pushStatus,
  pushBusy,
  onEnablePush,
  onDisablePush,
  onInstall,
  onSignOut,
}: {
  user: MobileUser;
  pushStatus: "idle" | "enabled" | "unsupported" | "unavailable";
  pushBusy: boolean;
  onEnablePush: () => void;
  onDisablePush: () => void;
  onInstall: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="grid gap-5">
      <section className="overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm">
        <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white">
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 size-48 rounded-full border-[28px] border-white/5" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-12 size-36 rounded-full bg-blue-500/15 blur-2xl" />
          <div className="relative flex items-center gap-4">
            <div className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-white/25 bg-white/10 text-lg font-bold text-white shadow-sm ring-4 ring-white/5">
              {user.avatar_url ? (
                <Image src={user.avatar_url} alt={user.name} fill sizes="64px" className="object-cover" />
              ) : (
                mobileInitials(user.name) || <User className="size-7" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-blue-200">My Profile</p>
              <h2 className="mt-1 break-words text-lg font-bold leading-tight">{user.name}</h2>
              <p className="mt-1 break-all text-xs text-blue-100/80">{user.email}</p>
            </div>
          </div>
          <div className="relative mt-4 flex flex-wrap gap-2">
            <MobileProfileBadge icon={BadgeCheck} label="Active" tone="active" />
            {user.roles?.length ? user.roles.map((role) => (
              <MobileProfileBadge key={role.name} icon={ShieldCheck} label={role.label} />
            )) : <MobileProfileBadge icon={ShieldCheck} label="Member" />}
          </div>
        </div>

        <div className="grid gap-4 bg-slate-50/70 p-3">
          <MobileProfileSection title="Personal Information" icon={User} iconClassName="text-blue-700" iconBgClassName="bg-blue-50">
            <MobileProfileRow label="Full Name" value={user.name} icon={User} />
            <MobileProfileRow label="Email Address" value={user.email} icon={MailOpen} />
            <MobileProfileRow label="Phone" value={user.phone} icon={Phone} />
            <MobileProfileRow label="Gender" value={formatMobileEnum(user.gender)} icon={Mars} />
            <MobileProfileRow label="Date of Birth" value={formatMobileDate(user.date_of_birth)} icon={CalendarDays} />
            <MobileProfileRow label="Marital Status" value={formatMobileEnum(user.marital_status)} icon={Users} />
            <MobileProfileRow label="Membership Type" value={membershipTypeLabel(user.membership_type, "-")} icon={BadgeCheck} />
            <MobileProfileRow label="Occupation" value={user.occupation} icon={BriefcaseBusiness} />
          </MobileProfileSection>

          <MobileProfileSection title="Education" icon={GraduationCap} iconClassName="text-violet-700" iconBgClassName="bg-violet-50">
            <MobileProfileRow
              label="Highest Education Level"
              value={educationLevelLabel(user.highest_education_level) || "-"}
              icon={GraduationCap}
            />
            {user.highest_education_level && user.highest_education_level !== "none" && user.highest_education_level !== "primary" ? (
              <MobileProfileRow label="Field of Study" value={user.education_field_of_study} icon={GraduationCap} />
            ) : null}
          </MobileProfileSection>

          <MobileProfileSection title="Address" icon={MapPin} iconClassName="text-emerald-700" iconBgClassName="bg-emerald-50">
            <MobileProfileRow label="Province" value={user.province} icon={MapPin} />
            <MobileProfileRow label="District" value={user.district} icon={Home} />
            <MobileProfileRow label="Sector" value={user.sector} icon={MapPin} />
            <MobileProfileRow label="Cell" value={user.cell} icon={MapPin} />
            <MobileProfileRow label="Village" value={user.village} icon={Home} />
          </MobileProfileSection>
        </div>
      </section>
      <p className="flex items-start gap-2 px-1 text-[11px] leading-4 text-slate-500">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        You stay signed in on this device until you sign out or your account session is revoked.
      </p>

      <section className="rounded-2xl border border-blue-100 bg-blue-50 p-4">
        <h2 className="font-bold text-blue-950">Phone notifications</h2>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          {pushStatus === "enabled"
            ? "Enabled for this device."
            : pushStatus === "unsupported"
              ? "This browser cannot receive app notifications."
              : pushStatus === "unavailable"
                ? "The server is waiting for notification keys."
                : "Receive account-specific alerts even when the app is closed."}
        </p>
        {pushStatus === "enabled" ? (
          <button
            onClick={onDisablePush}
            disabled={pushBusy}
            className="mt-3 inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-bold text-rose-700 disabled:opacity-60"
          >
            {pushBusy ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Bell className="size-4" />
            )}
            Disable notifications
          </button>
        ) : pushStatus !== "unsupported" ? (
          <button
            onClick={onEnablePush}
            disabled={pushBusy}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {pushBusy ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Bell className="size-4" />
            )}
            Enable notifications
          </button>
        ) : null}
      </section>

      <button
        onClick={onInstall}
        className="flex items-center justify-center gap-2 rounded-xl border border-blue-200 px-4 py-3 font-semibold text-blue-700"
      >
        <Download className="size-4" />
        Install or add to Home Screen
      </button>

      <button
        onClick={onSignOut}
        className="flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-3 font-semibold text-rose-700"
      >
        <LogOut className="size-4" />
        Sign out on this device
      </button>
    </div>
  );
}

function MobileProfileBadge({
  icon: Icon,
  label,
  tone = "role",
}: {
  icon: LucideIcon;
  label: string;
  tone?: "active" | "role";
}) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-sm ring-1 ${tone === "active" ? "bg-emerald-400/15 text-emerald-100 ring-emerald-200/20" : "bg-white/10 text-white ring-white/15"}`}>
      <Icon className={`size-3 ${tone === "active" ? "text-emerald-300" : "text-blue-200"}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function MobileProfileSection({
  title,
  icon: Icon,
  iconClassName,
  iconBgClassName,
  children,
}: {
  title: string;
  icon: LucideIcon;
  iconClassName: string;
  iconBgClassName: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-900/[0.03]">
      <h3 className="mb-2.5 flex items-center gap-2.5 text-sm font-bold text-slate-800">
        <span className={`grid size-9 place-items-center rounded-xl ${iconBgClassName}`}>
          <Icon className={`size-4 ${iconClassName}`} aria-hidden="true" />
        </span>
        {title}
      </h3>
      <div className="divide-y divide-slate-100">{children}</div>
    </section>
  );
}

function MobileProfileRow({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | null | undefined;
  icon: LucideIcon;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-50">
          <Icon className="size-3.5 text-slate-400" aria-hidden="true" />
        </span>
        <span className="text-xs text-slate-500">{label}</span>
      </div>
      <p className="max-w-[58%] break-words text-right text-xs font-semibold leading-5 text-slate-800">
        {value?.trim() || "-"}
      </p>
    </div>
  );
}

function formatMobileEnum(value: string | null | undefined) {
  if (!value) return "-";
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatMobileDate(value: string | null | undefined) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

function mobileInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}
