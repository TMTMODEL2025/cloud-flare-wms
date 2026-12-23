import test from "node:test";
import assert from "node:assert/strict";
import {
  RBAC_GROUPS,
  RBAC_MENU_REGISTRY,
  RBAC_MENUS_BY_GROUP,
  TOTAL_RBAC_MENU_COUNT,
  applySelfLockoutProtection,
  buildAdminFullPermissions,
  buildDefaultPermissionsForEmployee,
  canAccessSubMenu,
  canPerformSubMenuAction,
  deriveAllowedSectionsFromPermissions,
  getFirstPermittedDestination,
  getSubMenuActionFlags,
  resolveEmployeeRbacPermissions,
  resolveSubMenuIdFromNavigation,
  toggleActionInDraft,
  toggleGroupInDraft,
  toggleSubMenuInDraft,
} from "./rbacRegistry";

test("Master RBAC Registry covers all 6 groups and exact 50 sub-menus", () => {
  assert.equal(RBAC_GROUPS.length, 6);
  assert.equal(TOTAL_RBAC_MENU_COUNT, 50);
  assert.equal(RBAC_MENUS_BY_GROUP.overview.length, 1);
  assert.equal(RBAC_MENUS_BY_GROUP.fleet_ops.length, 14);
  assert.equal(RBAC_MENUS_BY_GROUP.slit_ops.length, 13);
  assert.equal(RBAC_MENUS_BY_GROUP.rm_ops.length, 8);
  assert.equal(RBAC_MENUS_BY_GROUP.coil_ops.length, 7);
  assert.equal(RBAC_MENUS_BY_GROUP.admin_hr.length, 7);

  // All IDs unique
  const uniqueIds = new Set(RBAC_MENU_REGISTRY.map((m) => m.id));
  assert.equal(uniqueIds.size, 50);
});

test("Default Department Matrix enforces exact scopes for Coil, Film, MH, SSRM, A&I, and Admin/Executive", () => {
  // Coil Operator: 7 Coil menus (view+operate) + Overview (view only)
  const coilPerms = buildDefaultPermissionsForEmployee({ role: "Operator", department: "Coil" });
  assert.equal(canAccessSubMenu(coilPerms, "coil.inbound"), true);
  assert.equal(canPerformSubMenuAction(coilPerms, "coil.inbound", "operate"), true);
  assert.equal(canPerformSubMenuAction(coilPerms, "coil.inbound", "approve"), false);
  assert.equal(canAccessSubMenu(coilPerms, "overview.dashboard"), true);
  assert.equal(getSubMenuActionFlags(coilPerms, "overview.dashboard").isReadOnly, true);
  assert.equal(canAccessSubMenu(coilPerms, "slit.inbound_outbound"), false);
  assert.equal(canAccessSubMenu(coilPerms, "mh.transport"), false);

  // Film Operator: 13 Slit/Film menus + Overview (view only)
  const filmPerms = buildDefaultPermissionsForEmployee({ role: "Operator", department: "Film" });
  assert.equal(canAccessSubMenu(filmPerms, "slit.inbound_outbound"), true);
  assert.equal(canAccessSubMenu(filmPerms, "slit.tmt_recheck_report"), true);
  assert.equal(canAccessSubMenu(filmPerms, "overview.dashboard"), true);
  assert.equal(getSubMenuActionFlags(filmPerms, "overview.dashboard").isReadOnly, true);
  assert.equal(canAccessSubMenu(filmPerms, "coil.inbound"), false);

  // MH Driver: 14 MH menus only (no Overview -> saves Dashboard Firestore reads!)
  const mhPerms = buildDefaultPermissionsForEmployee({ role: "Forklift Driver", department: "MH" });
  assert.equal(canAccessSubMenu(mhPerms, "mh.transport"), true);
  assert.equal(canAccessSubMenu(mhPerms, "mh.ev_charging"), true);
  assert.equal(canAccessSubMenu(mhPerms, "overview.dashboard"), false);
  assert.equal(canAccessSubMenu(mhPerms, "coil.inbound"), false);

  // SSRM Operator: 8 RM menus only
  const rmPerms = buildDefaultPermissionsForEmployee({ role: "Operator", department: "SSRM" });
  assert.equal(canAccessSubMenu(rmPerms, "rm.inbound"), true);
  assert.equal(canAccessSubMenu(rmPerms, "rm.layout_3d"), true);
  assert.equal(canAccessSubMenu(rmPerms, "rm.daily_report"), true);
  assert.equal(canAccessSubMenu(rmPerms, "overview.dashboard"), false);

  // A&I Inspector/Staff: 7 Admin menus (view + export) + Overview (view only)
  const aiPerms = buildDefaultPermissionsForEmployee({ role: "Inspector", department: "A&I" });
  assert.equal(canAccessSubMenu(aiPerms, "admin.workforce"), true);
  assert.equal(canPerformSubMenuAction(aiPerms, "admin.daily_report", "export"), true);
  assert.equal(canPerformSubMenuAction(aiPerms, "admin.workforce", "approve"), false);
  assert.equal(canAccessSubMenu(aiPerms, "overview.dashboard"), true);
  assert.equal(getSubMenuActionFlags(aiPerms, "overview.dashboard").isReadOnly, true);

  // Executive / Admin & Workforce / Manager: ALL 50 menus, ALL actions
  const execPerms = buildDefaultPermissionsForEmployee({ role: "Other", department: "Executive" });
  assert.equal(Object.keys(execPerms).length, 50);
  assert.equal(canPerformSubMenuAction(execPerms, "coil.outbound", "approve"), true);
  assert.equal(canPerformSubMenuAction(execPerms, "admin.workforce", "approve"), true);
});

test("Precedence: Custom Override > Role Overlay > Department Default", () => {
  // Even for a Coil employee, a Custom Override restricting them strictly to coil.operator_receive wins!
  const resolved = resolveEmployeeRbacPermissions({
    role: "Operator",
    department: "Coil",
    rbacMode: "custom",
    menuPermissions: {
      "coil.operator_receive": ["view", "operate"],
    },
  });

  assert.equal(resolved.rbacMode, "custom");
  assert.equal(resolved.enabledMenuCount, 1);
  assert.equal(canAccessSubMenu(resolved.permissions, "coil.operator_receive"), true);
  assert.equal(canAccessSubMenu(resolved.permissions, "coil.inbound"), false);
  assert.equal(canAccessSubMenu(resolved.permissions, "overview.dashboard"), false);
  assert.deepEqual(resolved.allowedSections, ["coil_ops"]);

  // First permitted destination skips Overview and lands straight on coil -> operator_receive
  const dest = getFirstPermittedDestination(resolved.permissions);
  assert.equal(dest.activeMenu, "coil");
  assert.equal(dest.subTab, "operator_receive");
  assert.equal(dest.subMenuId, "coil.operator_receive");
});

test("Self-lockout protection prevents Admin from removing admin.workforce from themselves", () => {
  const empty = {};
  const protectedPerms = applySelfLockoutProtection(empty, {
    isSelf: true,
    isAdminAccount: true,
  });
  assert.equal(canAccessSubMenu(protectedPerms, "admin.workforce"), true);
  assert.equal(canPerformSubMenuAction(protectedPerms, "admin.workforce", "approve"), true);

  // Non-self non-last-admin is not forced
  const otherPerms = applySelfLockoutProtection(empty, {
    isSelf: false,
    isAdminAccount: false,
    isLastActiveAdmin: false,
  });
  assert.equal(canAccessSubMenu(otherPerms, "admin.workforce"), false);
});

test("Navigation resolution maps activeMenu + subTab accurately across all modules", () => {
  assert.equal(resolveSubMenuIdFromNavigation({ activeMenu: "dashboard" }), "overview.dashboard");
  assert.equal(resolveSubMenuIdFromNavigation({ activeMenu: "transport" }), "mh.transport");
  assert.equal(resolveSubMenuIdFromNavigation({ activeMenu: "ev-charging" }), "mh.ev_charging");
  assert.equal(
    resolveSubMenuIdFromNavigation({ activeMenu: "slit", slitMode: "operator_receive" }),
    "slit.inbound_outbound"
  );
  assert.equal(
    resolveSubMenuIdFromNavigation({ activeMenu: "slit", slitMode: "tmt_recheck_report" }),
    "slit.tmt_recheck_report"
  );
  assert.equal(
    resolveSubMenuIdFromNavigation({ activeMenu: "coil", coilMode: "inbound_plan" }),
    "coil.inbound_plan"
  );
  assert.equal(
    resolveSubMenuIdFromNavigation({ activeMenu: "rm", rmMode: "layout_3d" }),
    "rm.layout_3d"
  );
  assert.equal(
    resolveSubMenuIdFromNavigation({ activeMenu: "admin", adminTab: "warning_letters" }),
    "admin.warning_letters"
  );
});

test("Modal draft helpers enforce view dependency and group toggling", () => {
  let draft = toggleSubMenuInDraft({}, "coil.outbound", true, ["view", "operate"]);
  assert.deepEqual(draft["coil.outbound"], ["view", "operate"]);

  // Adding approve automatically keeps view
  draft = toggleActionInDraft({}, "coil.outbound", "approve");
  assert.deepEqual(draft["coil.outbound"], ["view", "approve"]);

  // Unchecking view removes the menu completely
  draft = toggleActionInDraft(draft, "coil.outbound", "view");
  assert.equal(draft["coil.outbound"], undefined);

  // Group select all enables all 7 Coil menus
  draft = toggleGroupInDraft({}, "coil_ops", true, ["view", "operate", "export"]);
  assert.equal(Object.keys(draft).length, 7);
  assert.deepEqual(deriveAllowedSectionsFromPermissions(draft), ["coil_ops"]);

  // Admin full permissions enables all 50 menus
  const full = buildAdminFullPermissions();
  assert.equal(Object.keys(full).length, 50);
  assert.equal(deriveAllowedSectionsFromPermissions(full).length, 6);
});
