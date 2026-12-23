/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import { CloudUpload, Loader2, AlertTriangle } from "lucide-react";
import {
  MhWriteBufferState,
  flushMhBucketWriteBuffer,
  getMhWriteBufferState,
  subscribeMhWriteBufferState,
} from "../services/forkliftDataService";

interface MhSyncBufferBadgeProps {
  isEn?: boolean;
  className?: string;
}

/**
 * Compact inline Write Buffer queue badge for Material Handling headers.
 * Only renders when items are queued in the 7-second batch buffer, actively
 * flushing, or waiting to retry — keeping the header uncluttered when idle.
 */
export const MhSyncBufferBadge: React.FC<MhSyncBufferBadgeProps> = ({
  isEn = false,
  className = "",
}) => {
  const [bufferState, setBufferState] = useState<MhWriteBufferState>(() =>
    getMhWriteBufferState()
  );

  useEffect(() => {
    return subscribeMhWriteBufferState(setBufferState);
  }, []);

  const hasPending = bufferState.pendingRecordCount > 0;
  const hasError = Boolean(bufferState.lastError);

  if (!hasPending && !bufferState.isFlushing && !hasError) {
    return null;
  }

  const handleFlushNow = () => {
    void flushMhBucketWriteBuffer();
  };

  if (hasError && hasPending) {
    return (
      <button
        type="button"
        onClick={handleFlushNow}
        disabled={bufferState.isFlushing}
        title={bufferState.lastError || undefined}
        className={`inline-flex h-[34px] items-center gap-1.5 rounded-[4px] border border-[#f5c28b] bg-[#fff8ef] px-2.5 text-[12px] font-semibold leading-none text-[#9a5000] transition-colors hover:bg-[#ffefd9] cursor-pointer dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70 ${className}`}
      >
        <AlertTriangle size={13} className="shrink-0" />
        <span className="tabular-nums whitespace-nowrap">
          {isEn
            ? `Retry Sync (${bufferState.pendingRecordCount})`
            : `รอซิงค์ ${bufferState.pendingRecordCount} รายการ · ลองใหม่`}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleFlushNow}
      disabled={bufferState.isFlushing}
      title={
        isEn
          ? "Changes are saved locally and batched to Cloud every 7s. Click to sync immediately."
          : "บันทึกในเครื่องแล้ว และกำลังมัดรวมส่งขึ้น Cloud ทุก 7 วินาที (คลิกเพื่อซิงค์ทันที)"
      }
      className={`inline-flex h-[34px] items-center gap-1.5 rounded-[4px] border border-[#b9c9d2] bg-[#edf7fb] px-2.5 text-[12px] font-semibold leading-none text-[#075985] transition-colors hover:border-[#087eaf] hover:bg-[#dff1f9] cursor-pointer disabled:cursor-wait dark:border-[#1e3a5f] dark:bg-[#0f2544] dark:text-[#38bdf8] dark:hover:border-[#38bdf8] dark:hover:bg-[#153159] ${className}`}
    >
      {bufferState.isFlushing ? (
        <Loader2 size={13} className="shrink-0 animate-spin" />
      ) : (
        <CloudUpload size={13} className="shrink-0" />
      )}
      <span className="tabular-nums whitespace-nowrap">
        {bufferState.isFlushing
          ? isEn
            ? "Syncing batch..."
            : "กำลังซิงค์..."
          : isEn
          ? `Sync Now (${bufferState.pendingRecordCount})`
          : `รอซิงค์ ${bufferState.pendingRecordCount} · ซิงค์ทันที`}
      </span>
    </button>
  );
};
