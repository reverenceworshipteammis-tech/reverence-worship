import assert from "node:assert/strict";
import test from "node:test";
import {
  hasAnyPermission,
  hasPermission,
  mobileVisibleFeatures,
  permissionCapabilities,
} from "../src/lib/mobile-access";

test("hasPermission and hasAnyPermission handle wildcard and page/feature keys", () => {
  assert.equal(hasPermission(["*"], "discipline", "approve-permission-requests"), true);
  assert.equal(hasPermission(["discipline.view"], "discipline", "view"), true);
  assert.equal(hasPermission(["discipline.view"], "discipline", "approve-permission-requests"), false);
  assert.equal(hasPermission(["discipline.view"], "discipline"), true);
  assert.equal(hasPermission(["discipline.view"], "finance"), false);
  assert.equal(
    hasAnyPermission(["intercession.submit-forms"], "intercession", ["read-bible", "submit-forms"]),
    true,
  );
});

test("permissionCapabilities matches website member, discipline-dpt, and super-admin rules", () => {
  const memberCaps = permissionCapabilities([
    "discipline.view-own-permission-requests",
    "discipline.create-permission-requests",
  ]);
  assert.deepEqual(memberCaps, {
    view_own: true,
    view_all: false,
    create: true,
    approve: false,
    delete: false,
  });

  const excludedMemberCaps = permissionCapabilities(
    ["discipline.view-own-permission-requests", "discipline.create-permission-requests"],
    false,
  );
  assert.deepEqual(excludedMemberCaps, {
    view_own: true,
    view_all: false,
    create: false,
    approve: false,
    delete: false,
  });

  const approverCaps = permissionCapabilities(["discipline.approve-permission-requests"], false);
  assert.deepEqual(approverCaps, {
    view_own: true,
    view_all: true,
    create: false,
    approve: true,
    delete: false,
  });

  const fullDisciplineCaps = permissionCapabilities([
    "discipline.view",
    "discipline.create-permission-requests",
    "discipline.approve-permission-requests",
    "discipline.delete-permission-requests",
  ]);
  assert.deepEqual(fullDisciplineCaps, {
    view_own: true,
    view_all: true,
    create: true,
    approve: true,
    delete: true,
  });

  const superAdminCaps = permissionCapabilities(["*"], false);
  assert.deepEqual(superAdminCaps, {
    view_own: true,
    view_all: true,
    create: true,
    approve: true,
    delete: true,
  });
});

test("mobileVisibleFeatures mirrors website role visibility for super-admin, department roles, and members", () => {
  const superAdmin = mobileVisibleFeatures({
    roles: [{ name: "super-admin", label: "Super Admin" }],
    permissions: ["*"],
    is_parent: true,
  });
  assert.equal(superAdmin.superAdmin, true);
  assert.equal(superAdmin.performance, false);
  assert.equal(superAdmin.contributions, false);
  assert.equal(superAdmin.family, false);
  assert.equal(superAdmin.parent, false);
  assert.equal(superAdmin.disciplineDpt, true);
  assert.equal(superAdmin.hasAdminWorkspace, true);

  const disciplineLeader = mobileVisibleFeatures({
    roles: [{ name: "discipline-dpt", label: "Discipline Leader" }],
    permissions: [
      "performance.view",
      "contributions.view",
      "family.view",
      "intercession.read-bible",
      "discipline.view",
      "discipline.approve-permission-requests",
    ],
  });
  assert.equal(disciplineLeader.performance, true);
  assert.equal(disciplineLeader.disciplineDpt, true);
  assert.equal(disciplineLeader.financeDpt, false);
  assert.equal(disciplineLeader.hasAdminWorkspace, true);

  const member = mobileVisibleFeatures({
    roles: [{ name: "member", label: "Member" }],
    permissions: [
      "performance.view",
      "contributions.view",
      "family.view",
      "intercession.read-bible",
      "intercession.submit-forms",
      "music-ministry.view-playlists",
      "announcements.view",
      "discipline.view-own-permission-requests",
      "discipline.create-permission-requests",
    ],
  });
  assert.equal(member.permission, true);
  assert.equal(member.disciplineDpt, false);
  assert.equal(member.hasAdminWorkspace, false);
  assert.equal(member.bible, true);
  assert.equal(member.forms, true);
  assert.equal(member.playlists, true);

  const playlistManager = mobileVisibleFeatures({
    permissions: ["music-ministry.manage-playlists"],
  });
  assert.equal(playlistManager.playlists, true);
  assert.equal(playlistManager.managePlaylists, true);
});
