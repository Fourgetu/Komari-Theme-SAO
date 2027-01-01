import { memo } from "react";

// 排除 Go 零值时间（0001-01-01）与 Unix 0 占位时间
const MIN_VALID_OFFLINE_TS = Date.UTC(2000, 0, 1);

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function normalizeTimestamp(value: number | string | null | undefined): number | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    const ms = value > 1_000_000_000_000 ? value : value * 1000;
    return ms >= MIN_VALID_OFFLINE_TS ? ms : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed >= MIN_VALID_OFFLINE_TS
      ? parsed
      : null;
  }
  return null;
}

export function resolveOfflineTimestamp(
  updatedAt?: number | null,
  metaUpdatedAt?: string | null,
): number | null {
  return normalizeTimestamp(updatedAt) ?? normalizeTimestamp(metaUpdatedAt);
}

export function formatOfflineDate(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatOfflineDateTime(ts: number): string {
  const date = new Date(ts);
  return `${formatOfflineDate(ts)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export const NodeOfflineOverlay = memo(function NodeOfflineOverlay({
  updatedAt,
  metaUpdatedAt,
}: {
  updatedAt?: number | null;
  metaUpdatedAt?: string | null;
}) {
  const ts = resolveOfflineTimestamp(updatedAt, metaUpdatedAt);
  const label = ts != null ? `离线时间：${formatOfflineDate(ts)}` : "已离线";
  const tooltip = ts != null ? `最后上报：${formatOfflineDateTime(ts)}` : "节点当前离线";

  return (
    <div className="node-offline-overlay" role="status" aria-label={label}>
      <span className="node-offline-badge tabular" title={tooltip}>
        {label}
      </span>
    </div>
  );
});
