import { hasSuperAdminRole } from "@/lib/system-account-rules";

export type MobileRole = {
  name: string;
  label: string;
};

export type MobilePermissionCapabilities = {
  view_own: boolean;
  view_all: boolean;
  create: boolean;
  approve: boolean;
  delete: boolean;
};

export function hasPermission(
  permissions: readonly string[] | undefined,
  page: string,
  feature?: string,
) {
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes("*")) return true;
  if (feature) return permissions.includes(`${page}.${feature}`);
  return permissions.some((permission) => permission.startsWith(`${page}.`));
}

export function hasAnyPermission(
  permissions: readonly string[] | undefined,
  page: string,
  features: readonly string[],
) {
  if (!permissions || permissions.length === 0) return false;
  if (permissions.includes("*")) return true;
  return features.some((feature) => permissions.includes(`${page}.${feature}`));
}

export function permissionCapabilities(
  permissions: readonly string[] | undefined,
  allowPermissionRequests?: boolean | null,
): MobilePermissionCapabilities {
  const approve = hasPermission(permissions, "discipline", "approve-permission-requests");
  const remove = hasPermission(permissions, "discipline", "delete-permission-requests");
  const viewAll =
    approve
    || remove
    || hasPermission(permissions, "discipline", "view");
  const createPermission = hasPermission(permissions, "discipline", "create-permission-requests");
  const viewOwn =
    viewAll
    || createPermission
    || hasPermission(permissions, "discipline", "view-own-permission-requests");
  const create = createPermission && (approve || allowPermissionRequests !== false);

  return {
    view_own: viewOwn,
    view_all: viewAll,
    create,
    approve,
    delete: remove,
  };
}

export function mobileVisibleFeatures(user: {
  roles?: readonly MobileRole[];
  permissions?: readonly string[];
  is_parent?: boolean;
}) {
  const roleNames = (user.roles ?? []).map((role) => role.name);
  const superAdmin = hasSuperAdminRole(roleNames);
  const permissions = user.permissions ?? (superAdmin ? ["*"] : []);

  const performance = !superAdmin && hasPermission(permissions, "performance");
  const contributions = !superAdmin && hasPermission(permissions, "contributions");
  const family = !superAdmin && hasPermission(permissions, "family");
  const bible = hasPermission(permissions, "intercession", "read-bible");
  const forms = hasAnyPermission(permissions, "intercession", [
    "submit-forms",
    "create-forms",
    "manage-forms",
    "edit-forms",
    "view-submissions",
    "view-results",
    "view-reports",
    "export-reports",
  ]);
  const managePlaylists = hasPermission(permissions, "music-ministry", "manage-playlists");
  const deletePlaylists = hasPermission(permissions, "music-ministry", "delete-playlists");
  const playlists = hasPermission(permissions, "music-ministry", "view-playlists") || managePlaylists;
  const announcements = hasPermission(permissions, "announcements", "view");
  const permission = hasAnyPermission(permissions, "discipline", [
    "view-own-permission-requests",
    "create-permission-requests",
    "view",
    "approve-permission-requests",
    "delete-permission-requests",
  ]);
  const parent =
    !superAdmin
    && hasPermission(permissions, "parent", "view")
    && (
      Boolean(user.is_parent)
      || roleNames.some((role) => {
        const lower = role.toLowerCase();
        return lower === "admin" || lower === "parent";
      })
    );

  const disciplineDpt = hasAnyPermission(permissions, "discipline", [
    "view",
    "approve-permission-requests",
    "delete-permission-requests",
  ]);
  const musicDpt = hasPermission(permissions, "music-ministry", "view");
  const manageSongs = hasPermission(permissions, "music-ministry", "manage-songs");
  const intercessionDpt = hasPermission(permissions, "intercession", "view");
  const intercessionCreate = hasPermission(permissions, "intercession", "create-forms");
  const intercessionManage = hasPermission(permissions, "intercession", "manage-forms");
  const intercessionReports = hasAnyPermission(permissions, "intercession", ["view-reports", "view-submissions", "export-reports"]);
  const socialDpt = hasPermission(permissions, "social-fellowship", "view");
  const financeDpt = hasPermission(permissions, "finance", "view");
  const announcementsManage = hasPermission(permissions, "announcements", "create");
  // The user-management screen reads the user list, so it must require the
  // same explicit View permission as its API endpoint. Other Users features
  // (change status, assign roles, etc.) must not expose an empty screen.
  const usersDpt = hasPermission(permissions, "users", "view");
  const probationDpt = hasPermission(permissions, "probation", "view");
  const actionPlans = hasPermission(permissions, "reports", "view");
  const permissionsManager = hasPermission(permissions, "permissions");
  const settings = hasPermission(permissions, "settings");

  const hasAdminWorkspace =
    superAdmin
    || disciplineDpt
    || musicDpt
    || intercessionDpt
    || socialDpt
    || financeDpt
    || announcementsManage
    || usersDpt
    || probationDpt
    || actionPlans
    || permissionsManager
    || settings;

  return {
    superAdmin,
    performance,
    contributions,
    family,
    bible,
    forms,
    playlists,
    announcements,
    community: true,
    permission,
    parent,
    disciplineDpt,
    musicDpt,
    manageSongs,
    managePlaylists,
    deletePlaylists,
    intercessionDpt,
    intercessionCreate,
    intercessionManage,
    intercessionReports,
    socialDpt,
    financeDpt,
    announcementsManage,
    usersDpt,
    probationDpt,
    actionPlans,
    permissionsManager,
    settings,
    hasAdminWorkspace,
  };
}
