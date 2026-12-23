/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Employee,
  RbacAction,
  RbacMode,
  RbacPermissionMap,
  WmsActivityLogRecord,
  WmsSectionId,
  WmsSessionUser,
} from "../types/officer";
import {
  appendWmsActivityLog,
  fetchWmsEmployeeByIdFromCloud,
  formatLocalTimestamp,
  getActiveWmsSessionUser,
  LogActivityInput,
  saveWmsEmployeeToCloud,
  setActiveWmsSessionUser,
} from "../services/authWorkforceService";
import {
  ALL_WMS_SECTION_IDS,
  canAccessMenu as canAccessLegacySectionMenu,
  getSectionMeta,
} from "../utils/sectionPermissions";
import {
  canAccessSubMenu as checkSubMenuPermission,
  canPerformSubMenuAction,
  getFirstPermittedDestination as resolveFirstPermittedDestination,
  getSubMenuActionFlags,
  hasAnySubMenuInGroup,
  MenuActionFlags,
  PermittedDestination,
  resolveEmployeeRbacPermissions,
  resolveSubMenuIdFromNavigation,
} from "../utils/rbacRegistry";

export function normalizeEmployeeIdInput(raw: string): string {
  const thaiDigits = "๐๑๒๓๔๕๖๗๘๙";
  const ascii = String(raw || "")
    .replace(/[๐-๙]/g, (ch) => String(thaiDigits.indexOf(ch)))
    .trim()
    .toUpperCase();
  return ascii;
}

export interface LoginAttemptResult {
  success: boolean;
  error?: string;
  user?: WmsSessionUser;
  landingMenu?: string;
  landingSubTab?: string;
  landingDestination?: PermittedDestination;
}

interface AuthContextValue {
  currentUser: WmsSessionUser | null;
  hasActiveAdmin: boolean;
  isSwitchModalOpen: boolean;
  rbacMode: RbacMode;
  rbacPermissions: RbacPermissionMap;
  openSwitchUserModal: () => void;
  closeSwitchUserModal: () => void;
  loginWithEmployeeId: (
    employeeIdInput: string,
    selectedSection?: WmsSectionId | "all"
  ) => Promise<LoginAttemptResult>;
  bootstrapFirstAdmin: (params: {
    employeeId: string;
    employeeName: string;
    phoneNumber?: string;
  }) => Promise<LoginAttemptResult>;
  grantInitialAdminAccess: (employeeIdInput: string) => Promise<LoginAttemptResult>;
  logout: () => void;
  canAccessMenu: (menuId: string) => boolean;
  canAccessSubMenu: (subMenuId: string) => boolean;
  canPerformAction: (subMenuId: string, action: RbacAction) => boolean;
  getMenuActions: (subMenuId: string) => MenuActionFlags;
  getFirstPermittedDestination: (
    preferredSection?: WmsSectionId | "all"
  ) => PermittedDestination;
  getDefaultMenu: (preferredSection?: WmsSectionId | "all") => string;
  recordActivity: (input: LogActivityInput) => Promise<WmsActivityLogRecord>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  employees: Employee[];
  onRegisterBootstrapEmployee: (emp: Employee) => void;
  onSessionNotice?: (msg: string) => void;
  children: React.ReactNode;
}

const EMPTY_PERMISSIONS: RbacPermissionMap = {};

export function AuthProvider({
  employees,
  onRegisterBootstrapEmployee,
  onSessionNotice,
  children,
}: AuthProviderProps) {
  const [currentUser, setCurrentUser] = useState<WmsSessionUser | null>(() =>
    getActiveWmsSessionUser()
  );
  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState<boolean>(false);

  const hasActiveAdmin = useMemo(
    () =>
      employees.some((e) => {
        if (e.employmentStatus !== "Active") return false;
        const resolved = resolveEmployeeRbacPermissions(e);
        return checkSubMenuPermission(resolved.permissions, "admin.workforce");
      }),
    [employees]
  );

  // Resolve current user's effective Master RBAC permissions
  const resolvedRbac = useMemo(() => {
    if (!currentUser) return null;
    return resolveEmployeeRbacPermissions(currentUser);
  }, [currentUser]);

  const rbacPermissions = resolvedRbac?.permissions ?? EMPTY_PERMISSIONS;
  const rbacMode: RbacMode = resolvedRbac?.rbacMode ?? "default";

  // Sync active session against live employeeRoster changes (permission edits or deactivation)
  useEffect(() => {
    if (!currentUser) return;
    if (employees.length === 0) return;

    const matched = employees.find(
      (e) =>
        normalizeEmployeeIdInput(e.employeeId) ===
        normalizeEmployeeIdInput(currentUser.employeeId)
    );

    if (!matched) {
      return;
    }

    if (matched.employmentStatus !== "Active") {
      setActiveWmsSessionUser(null);
      setCurrentUser(null);
      setIsSwitchModalOpen(false);
      onSessionNotice?.(
        `บัญชีพนักงาน ${matched.employeeId} (${matched.employeeName}) ถูกระงับการใช้งาน`
      );
      return;
    }

    const latestResolved = resolveEmployeeRbacPermissions(matched);
    const latestSections = latestResolved.allowedSections;
    const sameSections =
      latestSections.length === currentUser.allowedSections.length &&
      latestSections.every((s, idx) => s === currentUser.allowedSections[idx]);
    const latestMode = matched.rbacMode === "custom" ? "custom" : "default";
    const currentMode = currentUser.rbacMode === "custom" ? "custom" : "default";
    const sameRbacMap =
      JSON.stringify(matched.menuPermissions ?? null) ===
      JSON.stringify(currentUser.menuPermissions ?? null);

    if (
      !sameSections ||
      latestMode !== currentMode ||
      !sameRbacMap ||
      matched.employeeName !== currentUser.employeeName ||
      matched.department !== currentUser.department ||
      matched.jobPosition !== currentUser.jobPosition ||
      matched.role !== currentUser.role
    ) {
      const refreshed: WmsSessionUser = {
        ...currentUser,
        employeeName: matched.employeeName,
        department: matched.department,
        jobPosition: matched.jobPosition,
        role: matched.role,
        allowedSections: latestSections,
        rbacMode: latestMode,
        menuPermissions:
          latestMode === "custom" ? matched.menuPermissions : undefined,
      };
      setActiveWmsSessionUser(refreshed);
      setCurrentUser(refreshed);
    }
  }, [employees, currentUser, onSessionNotice]);

  const loginWithEmployeeId = useCallback(
    async (
      employeeIdInput: string,
      selectedSection: WmsSectionId | "all" = "all"
    ): Promise<LoginAttemptResult> => {
      const normalizedId = normalizeEmployeeIdInput(employeeIdInput);
      if (!normalizedId) {
        return {
          success: false,
          error: "กรุณากรอกรหัสพนักงานก่อนเข้าสู่ระบบ",
        };
      }

      let matched =
        employees.find(
          (e) =>
            normalizeEmployeeIdInput(e.employeeId) === normalizedId ||
            normalizeEmployeeIdInput(e.id) === normalizedId
        ) || null;

      // Fast direct single-document cloud lookup fallback (~100ms, 1 read)
      // Ensures login works immediately even before the full roster finishes syncing
      if (!matched) {
        try {
          const cloudMatch = await fetchWmsEmployeeByIdFromCloud(normalizedId);
          if (cloudMatch) {
            matched = cloudMatch;
            onRegisterBootstrapEmployee(cloudMatch);
          }
        } catch (err) {
          console.warn("Direct cloud lookup for employee failed:", err);
        }
      }

      if (!matched) {
        return {
          success: false,
          error: `ไม่พบรหัสพนักงาน "${normalizedId}" ในฐานข้อมูลงานบริหารและกำลังพล`,
        };
      }

      if (matched.employmentStatus !== "Active") {
        return {
          success: false,
          error: `พนักงาน ${matched.employeeId} (${matched.employeeName}) มีสถานะ Inactive ไม่สามารถเข้าใช้งานได้`,
        };
      }

      const resolved = resolveEmployeeRbacPermissions(matched);
      const allowedSections = resolved.allowedSections;

      if (resolved.enabledMenuCount === 0) {
        return {
          success: false,
          error: `พนักงาน ${matched.employeeId} (${matched.employeeName}) ยังไม่ได้รับสิทธิ์เข้าถึงเมนูใดในระบบ กรุณาติดต่อผู้ดูแลระบบ`,
        };
      }

      if (
        selectedSection !== "all" &&
        !allowedSections.includes(selectedSection)
      ) {
        const targetMeta = getSectionMeta(selectedSection);
        return {
          success: false,
          error: `รหัสพนักงาน ${matched.employeeId} (${matched.employeeName}) ไม่มีสิทธิ์เข้าใช้งานส่วนงาน "${targetMeta.shortLabelTh}"`,
        };
      }

      const { timestamp } = formatLocalTimestamp();
      const sessionUser: WmsSessionUser = {
        employeeId: normalizeEmployeeIdInput(matched.employeeId),
        employeeName: matched.employeeName.trim(),
        department: matched.department,
        jobPosition: matched.jobPosition,
        role: matched.role,
        allowedSections,
        rbacMode: matched.rbacMode === "custom" ? "custom" : "default",
        menuPermissions:
          matched.rbacMode === "custom" ? matched.menuPermissions : undefined,
        loginSection: selectedSection,
        loggedInAt: timestamp,
      };

      setActiveWmsSessionUser(sessionUser);
      setCurrentUser(sessionUser);
      setIsSwitchModalOpen(false);

      const landingDestination = resolveFirstPermittedDestination(
        resolved.permissions,
        selectedSection
      );

      void appendWmsActivityLog({
        module: "System Auth",
        sectionId:
          selectedSection !== "all"
            ? selectedSection
            : landingDestination.group || allowedSections[0] || "overview",
        reference: sessionUser.employeeId,
        activity: `เข้าสู่ระบบ (${sessionUser.employeeName} · ${
          selectedSection === "all"
            ? `เริ่มที่ ${landingDestination.labelTh}`
            : getSectionMeta(selectedSection).shortLabelTh
        })`,
        status: "Completed",
        userOverride: sessionUser,
      }).catch(() => {
        // non-blocking
      });

      return {
        success: true,
        user: sessionUser,
        landingMenu: landingDestination.activeMenu,
        landingSubTab: landingDestination.subTab,
        landingDestination,
      };
    },
    [employees, onRegisterBootstrapEmployee]
  );

  const bootstrapFirstAdmin = useCallback(
    async (params: {
      employeeId: string;
      employeeName: string;
      phoneNumber?: string;
    }): Promise<LoginAttemptResult> => {
      if (hasActiveAdmin) {
        return {
          success: false,
          error:
            "ระบบมีผู้ดูแลงานบริหารและกำลังพลอยู่แล้ว กรุณาเข้าสู่ระบบด้วยรหัสผู้ดูแลที่มีอยู่",
        };
      }

      const normalizedId = normalizeEmployeeIdInput(params.employeeId);
      const trimmedName = params.employeeName.trim();

      if (!normalizedId || !trimmedName) {
        return {
          success: false,
          error: "กรุณากรอกทั้งรหัสพนักงานและชื่อ-นามสกุลผู้ดูแลระบบ",
        };
      }

      const duplicate = employees.some(
        (e) => normalizeEmployeeIdInput(e.employeeId) === normalizedId
      );
      if (duplicate) {
        return {
          success: false,
          error: `รหัสพนักงาน "${normalizedId}" มีอยู่ในระบบแล้ว กรุณาใช้รหัสใหม่ หรือเลือกมอบสิทธิ์ให้พนักงานที่มีอยู่`,
        };
      }

      const { timestamp } = formatLocalTimestamp();
      const newAdmin: Employee = {
        id: normalizedId,
        employeeId: normalizedId,
        employeeName: trimmedName,
        department: "Admin & Workforce",
        jobPosition: "System Administrator / HR Manager",
        role: "Manager",
        phoneNumber: params.phoneNumber?.trim() || "",
        employmentStatus: "Active",
        allowedSections: [...ALL_WMS_SECTION_IDS],
        rbacMode: "default",
        notes: "Initial Admin & HR account created during setup",
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      try {
        await saveWmsEmployeeToCloud(newAdmin);
      } catch (err) {
        return {
          success: false,
          error:
            err instanceof Error
              ? `ไม่สามารถบันทึกผู้ดูแลระบบไปยังฐานข้อมูลกลางได้: ${err.message}`
              : "ไม่สามารถบันทึกผู้ดูแลระบบไปยังฐานข้อมูลกลางได้ กรุณาลองใหม่อีกครั้ง",
        };
      }

      onRegisterBootstrapEmployee(newAdmin);

      const sessionUser: WmsSessionUser = {
        employeeId: newAdmin.employeeId,
        employeeName: newAdmin.employeeName,
        department: newAdmin.department,
        jobPosition: newAdmin.jobPosition,
        role: newAdmin.role,
        allowedSections: [...ALL_WMS_SECTION_IDS],
        rbacMode: "default",
        loginSection: "all",
        loggedInAt: timestamp,
      };

      setActiveWmsSessionUser(sessionUser);
      setCurrentUser(sessionUser);
      setIsSwitchModalOpen(false);

      void appendWmsActivityLog({
        module: "Admin & Workforce",
        sectionId: "admin_hr",
        reference: newAdmin.employeeId,
        activity: `ลงทะเบียนผู้ดูแลระบบเริ่มต้น (${newAdmin.employeeName}) และเข้าสู่ระบบ`,
        status: "Completed",
        userOverride: sessionUser,
      }).catch(() => {
        // non-blocking
      });

      return {
        success: true,
        user: sessionUser,
        landingMenu: "admin",
        landingSubTab: "workforce",
        landingDestination: {
          subMenuId: "admin.workforce",
          activeMenu: "admin",
          subTab: "workforce",
          group: "admin_hr",
          labelTh: "ทะเบียนพนักงาน & สิทธิ์ส่วนงาน",
        },
      };
    },
    [employees, hasActiveAdmin, onRegisterBootstrapEmployee]
  );

  const grantInitialAdminAccess = useCallback(
    async (employeeIdInput: string): Promise<LoginAttemptResult> => {
      if (hasActiveAdmin) {
        return {
          success: false,
          error:
            "ระบบมีผู้ดูแลงานบริหารและกำลังพลอยู่แล้ว ไม่สามารถมอบสิทธิ์จากหน้าล็อกอินซ้ำได้",
        };
      }

      const normalizedId = normalizeEmployeeIdInput(employeeIdInput);
      if (!normalizedId) {
        return {
          success: false,
          error: "กรุณาเลือกหรือกรอกรหัสพนักงานที่ต้องการมอบสิทธิ์ Admin & HR",
        };
      }

      const matched = employees.find(
        (e) => normalizeEmployeeIdInput(e.employeeId) === normalizedId
      );
      if (!matched) {
        return {
          success: false,
          error: `ไม่พบรหัสพนักงาน "${normalizedId}" ในระบบ`,
        };
      }

      if (matched.employmentStatus !== "Active") {
        return {
          success: false,
          error: `พนักงาน ${matched.employeeId} (${matched.employeeName}) มีสถานะ Inactive ไม่สามารถตั้งเป็นผู้ดูแลระบบได้`,
        };
      }

      const { timestamp } = formatLocalTimestamp();
      const updatedEmp: Employee = {
        ...matched,
        allowedSections: [...ALL_WMS_SECTION_IDS],
        rbacMode: "default",
        menuPermissions: undefined,
        updatedAt: timestamp,
      };

      try {
        await saveWmsEmployeeToCloud(updatedEmp);
      } catch (err) {
        return {
          success: false,
          error:
            err instanceof Error
              ? `ไม่สามารถอัปเดตสิทธิ์ผู้ดูแลระบบได้: ${err.message}`
              : "ไม่สามารถอัปเดตสิทธิ์ผู้ดูแลระบบได้ กรุณาลองใหม่อีกครั้ง",
        };
      }

      onRegisterBootstrapEmployee(updatedEmp);

      const sessionUser: WmsSessionUser = {
        employeeId: normalizeEmployeeIdInput(updatedEmp.employeeId),
        employeeName: updatedEmp.employeeName.trim(),
        department: updatedEmp.department,
        jobPosition: updatedEmp.jobPosition,
        role: updatedEmp.role,
        allowedSections: [...ALL_WMS_SECTION_IDS],
        rbacMode: "default",
        loginSection: "all",
        loggedInAt: timestamp,
      };

      setActiveWmsSessionUser(sessionUser);
      setCurrentUser(sessionUser);
      setIsSwitchModalOpen(false);

      void appendWmsActivityLog({
        module: "Admin & Workforce",
        sectionId: "admin_hr",
        reference: sessionUser.employeeId,
        activity: `มอบสิทธิ์ผู้ดูแลงานบริหารและกำลังพลเริ่มต้นให้ ${sessionUser.employeeId} (${sessionUser.employeeName})`,
        status: "Completed",
        userOverride: sessionUser,
      }).catch(() => {
        // non-blocking
      });

      return {
        success: true,
        user: sessionUser,
        landingMenu: "admin",
        landingSubTab: "workforce",
        landingDestination: {
          subMenuId: "admin.workforce",
          activeMenu: "admin",
          subTab: "workforce",
          group: "admin_hr",
          labelTh: "ทะเบียนพนักงาน & สิทธิ์ส่วนงาน",
        },
      };
    },
    [employees, hasActiveAdmin, onRegisterBootstrapEmployee]
  );

  const logout = useCallback(() => {
    const prev = currentUser;
    if (prev) {
      void appendWmsActivityLog({
        module: "System Auth",
        sectionId: prev.allowedSections[0] || "overview",
        reference: prev.employeeId,
        activity: `ออกจากระบบ (${prev.employeeName})`,
        status: "Completed",
        userOverride: prev,
      });
    }
    setActiveWmsSessionUser(null);
    setCurrentUser(null);
    setIsSwitchModalOpen(false);
  }, [currentUser]);

  const canAccessSubMenu = useCallback(
    (subMenuId: string): boolean => {
      if (!currentUser) return false;
      return checkSubMenuPermission(rbacPermissions, subMenuId);
    },
    [currentUser, rbacPermissions]
  );

  const canPerformAction = useCallback(
    (subMenuId: string, action: RbacAction): boolean => {
      if (!currentUser) return false;
      return canPerformSubMenuAction(rbacPermissions, subMenuId, action);
    },
    [currentUser, rbacPermissions]
  );

  const getMenuActions = useCallback(
    (subMenuId: string): MenuActionFlags => {
      if (!currentUser) {
        return {
          canView: false,
          canOperate: false,
          canApprove: false,
          canExport: false,
          isReadOnly: false,
        };
      }
      return getSubMenuActionFlags(rbacPermissions, subMenuId);
    },
    [currentUser, rbacPermissions]
  );

  const checkMenuAccess = useCallback(
    (menuId: string): boolean => {
      if (!currentUser) return false;
      if (menuId === "dashboard" || menuId === "overview") {
        return checkSubMenuPermission(rbacPermissions, "overview.dashboard");
      }
      if (menuId === "slit") {
        return hasAnySubMenuInGroup(rbacPermissions, "slit_ops");
      }
      if (menuId === "coil") {
        return hasAnySubMenuInGroup(rbacPermissions, "coil_ops");
      }
      if (menuId === "rm") {
        return hasAnySubMenuInGroup(rbacPermissions, "rm_ops");
      }
      if (menuId === "admin") {
        return hasAnySubMenuInGroup(rbacPermissions, "admin_hr");
      }
      const directSubId = resolveSubMenuIdFromNavigation({ activeMenu: menuId });
      if (directSubId) {
        return checkSubMenuPermission(rbacPermissions, directSubId);
      }
      return canAccessLegacySectionMenu(currentUser.allowedSections, menuId);
    },
    [currentUser, rbacPermissions]
  );

  const getFirstPermittedDestination = useCallback(
    (preferredSection?: WmsSectionId | "all"): PermittedDestination => {
      return resolveFirstPermittedDestination(
        rbacPermissions,
        preferredSection ?? currentUser?.loginSection
      );
    },
    [rbacPermissions, currentUser?.loginSection]
  );

  const getDefaultMenu = useCallback(
    (preferredSection?: WmsSectionId | "all"): string => {
      if (!currentUser) return "dashboard";
      return resolveFirstPermittedDestination(
        rbacPermissions,
        preferredSection ?? currentUser.loginSection
      ).activeMenu;
    },
    [currentUser, rbacPermissions]
  );

  const recordActivity = useCallback((input: LogActivityInput) => {
    return appendWmsActivityLog(input);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      currentUser,
      hasActiveAdmin,
      isSwitchModalOpen,
      rbacMode,
      rbacPermissions,
      openSwitchUserModal: () => setIsSwitchModalOpen(true),
      closeSwitchUserModal: () => setIsSwitchModalOpen(false),
      loginWithEmployeeId,
      bootstrapFirstAdmin,
      grantInitialAdminAccess,
      logout,
      canAccessMenu: checkMenuAccess,
      canAccessSubMenu,
      canPerformAction,
      getMenuActions,
      getFirstPermittedDestination,
      getDefaultMenu,
      recordActivity,
    }),
    [
      currentUser,
      hasActiveAdmin,
      isSwitchModalOpen,
      rbacMode,
      rbacPermissions,
      loginWithEmployeeId,
      bootstrapFirstAdmin,
      grantInitialAdminAccess,
      logout,
      checkMenuAccess,
      canAccessSubMenu,
      canPerformAction,
      getMenuActions,
      getFirstPermittedDestination,
      getDefaultMenu,
      recordActivity,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
