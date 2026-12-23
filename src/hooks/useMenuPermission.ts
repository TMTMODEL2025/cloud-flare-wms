/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useMemo } from "react";
import { useAuth } from "../contexts/AuthContext";
import { MenuActionFlags } from "../utils/rbacRegistry";

/**
 * Returns 4-level RBAC action permissions for a specific sub-menu ID
 * (view / operate / approve / export + isReadOnly convenience flag).
 */
export function useMenuPermission(subMenuId: string): MenuActionFlags {
  const { getMenuActions } = useAuth();
  return useMemo(() => getMenuActions(subMenuId), [getMenuActions, subMenuId]);
}

export function useSubMenuAccess() {
  const { canAccessSubMenu, canPerformAction, getMenuActions, rbacPermissions } =
    useAuth();
  return {
    canAccessSubMenu,
    canPerformAction,
    getMenuActions,
    rbacPermissions,
  };
}
