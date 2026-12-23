/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const DEFAULT_COIL_MACHINES: readonly string[] = [
  "CL01",
  "CL02",
  "CL03",
  "CL04",
  "CL05",
  "CL06",
  "SM01",
  "SM02",
  "SM03",
  "SM04",
];

export interface CoilMachineCategory {
  id: string;
  label: string;
  machines: string[];
}

export function normalizeCoilMachineName(raw: string): string {
  return String(raw || "")
    .replace(/[\x00-\x1F\x7F\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, 32);
}

export function sanitizeCoilMachineList(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) return [...DEFAULT_COIL_MACHINES];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of rawList) {
    const clean = normalizeCoilMachineName(String(item ?? ""));
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  }
  return unique.length > 0 ? unique : [...DEFAULT_COIL_MACHINES];
}

export function addCoilMachineToList(
  currentList: string[],
  rawName: string
): {
  nextList: string[];
  added?: string;
  error?: "empty" | "duplicate";
} {
  const clean = normalizeCoilMachineName(rawName);
  if (!clean) {
    return { nextList: currentList, error: "empty" };
  }
  if (currentList.some((m) => normalizeCoilMachineName(m) === clean)) {
    return { nextList: currentList, error: "duplicate" };
  }
  return {
    nextList: [...currentList, clean],
    added: clean,
  };
}

export function removeCoilMachineFromList(
  currentList: string[],
  machineId: string
): {
  nextList: string[];
  removed?: string;
  error?: "min_one" | "not_found";
} {
  const target = normalizeCoilMachineName(machineId);
  const exists = currentList.some((m) => normalizeCoilMachineName(m) === target);
  if (!exists) {
    return { nextList: currentList, error: "not_found" };
  }
  if (currentList.length <= 1) {
    return { nextList: currentList, error: "min_one" };
  }
  return {
    nextList: currentList.filter((m) => normalizeCoilMachineName(m) !== target),
    removed: target,
  };
}

export function renameCoilMachineInList(
  currentList: string[],
  oldMachineId: string,
  newRawName: string
): {
  nextList: string[];
  renamedFrom?: string;
  renamedTo?: string;
  error?: "empty" | "not_found" | "unchanged" | "duplicate";
} {
  const oldTarget = normalizeCoilMachineName(oldMachineId);
  const idx = currentList.findIndex((m) => normalizeCoilMachineName(m) === oldTarget);
  if (idx === -1) {
    return { nextList: currentList, error: "not_found" };
  }
  const cleanNew = normalizeCoilMachineName(newRawName);
  if (!cleanNew) {
    return { nextList: currentList, error: "empty" };
  }
  if (cleanNew === oldTarget) {
    return { nextList: currentList, error: "unchanged" };
  }
  if (
    currentList.some(
      (m, i) => i !== idx && normalizeCoilMachineName(m) === cleanNew
    )
  ) {
    return { nextList: currentList, error: "duplicate" };
  }
  const nextList = [...currentList];
  nextList[idx] = cleanNew;
  return {
    nextList,
    renamedFrom: currentList[idx],
    renamedTo: cleanNew,
  };
}

export function buildCoilMachineCategories(
  machines: string[],
  isThai = true
): CoilMachineCategory[] {
  const list = machines.length > 0 ? machines : [...DEFAULT_COIL_MACHINES];
  const clMachines = list.filter((m) => m.startsWith("CL"));
  const smMachines = list.filter((m) => m.startsWith("SM"));
  const otherMachines = list.filter(
    (m) => !m.startsWith("CL") && !m.startsWith("SM")
  );

  const categories: CoilMachineCategory[] = [
    {
      id: "ALL",
      label: isThai
        ? `ทั้งหมด (${list.length} เครื่อง)`
        : `All (${list.length})`,
      machines: list,
    },
  ];

  if (clMachines.length > 0) {
    categories.push({
      id: "CL",
      label: `CL (${clMachines.length})`,
      machines: clMachines,
    });
  }

  if (smMachines.length > 0) {
    categories.push({
      id: "SM",
      label: `SM (${smMachines.length})`,
      machines: smMachines,
    });
  }

  if (otherMachines.length > 0) {
    categories.push({
      id: "OTHER",
      label: isThai
        ? `อื่นๆ (${otherMachines.length})`
        : `Other (${otherMachines.length})`,
      machines: otherMachines,
    });
  }

  return categories;
}
