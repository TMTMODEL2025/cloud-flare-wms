import React, { lazy } from "react";

export type BoundaryErrorKind = "chunk_load" | "storage_quota" | "runtime";

const DYNAMIC_IMPORT_PATTERNS: readonly RegExp[] = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /loading chunk [\d\w-]+ failed/i,
  /chunkloaderror/i,
  /unable to preload css/i,
];

const STORAGE_QUOTA_PATTERNS: readonly RegExp[] = [
  /quotaexceedederror/i,
  /quota_exceeded_err/i,
  /exceeded the quota/i,
  /storage quota/i,
  /internal assertion failed/i,
];

export function extractErrorMessage(error: unknown): string {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message || error.name || "";
  if (typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message ?? "");
  }
  return String(error);
}

export function isDynamicImportError(error: unknown): boolean {
  const msg = extractErrorMessage(error);
  return DYNAMIC_IMPORT_PATTERNS.some((re) => re.test(msg));
}

export function isStorageQuotaError(error: unknown): boolean {
  const msg = extractErrorMessage(error);
  return STORAGE_QUOTA_PATTERNS.some((re) => re.test(msg));
}

export function classifyBoundaryError(errorOrMessage: unknown): BoundaryErrorKind {
  if (isDynamicImportError(errorOrMessage)) return "chunk_load";
  if (isStorageQuotaError(errorOrMessage)) return "storage_quota";
  return "runtime";
}

export interface RetryDynamicImportOptions {
  retries?: number;
  delayMs?: number;
}

/**
 * Retries transient dynamic import failures (e.g. brief Wi-Fi drops or server restart)
 * before bubbling up to the ErrorBoundary.
 */
export async function retryDynamicImport<T>(
  importer: () => Promise<T>,
  options?: RetryDynamicImportOptions
): Promise<T> {
  const retries = options?.retries ?? 2;
  const delayMs = options?.delayMs ?? 450;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await importer();
    } catch (err) {
      lastError = err;
      if (attempt >= retries || !isDynamicImportError(err)) {
        throw err;
      }
      const waitMs = delayMs * (attempt + 1);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

/**
 * Drop-in replacement for React.lazy that automatically retries transient
 * dynamic module fetch errors without losing user state.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  options?: RetryDynamicImportOptions
): React.LazyExoticComponent<T> {
  return lazy(() => retryDynamicImport(importer, options));
}
