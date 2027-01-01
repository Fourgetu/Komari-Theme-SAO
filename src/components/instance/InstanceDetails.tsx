import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Check, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useNodeMeta, useNodeMetrics } from "@/hooks/useNode";
import { useNodeProvider } from "@/hooks/useNodeProvider";
import { useMinuteClock } from "@/hooks/useClock";
import { useTodayTrafficStats } from "@/hooks/useTodayTrafficStats";
import { InstanceSwitcher } from "./InstanceSwitcher";
import {
  formatTodayPeakValue,
  formatTodayTrafficValue,
} from "./instanceTodayTrafficFormat";
import {
  getCpuBenchmarkRating,
  getPassMarkCpuLookupUrl,
} from "@/utils/cpuBenchmark";
import {
  formatBytes,
  formatUptimeDays,
} from "@/utils/format";
import { isPublicIp } from "@/utils/ipAddress";
import { getNodeIpList } from "@/utils/providerInfo";
import { resolveTrafficCycleDisplay, resolveTrafficUsage } from "@/utils/traffic";
import { InstancePanel } from "./InstancePanel";

// Intl.DateTimeFormat 构造开销大，复用一个实例，别每次 metrics 更新都重建
const TIME_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function InstanceDetails({
  uuid,
  onNodeReady,
}: {
  uuid: string;
  onNodeReady?: () => (() => void) | void;
}) {
  const now = useMinuteClock();
  const { data: me } = useAuth();
  const meta = useNodeMeta(uuid);
  const metrics = useNodeMetrics(uuid);
  const isLoggedIn = me?.logged_in === true;
  const ips = meta ? getNodeIpList(meta) : [];
  // 后端 common:getNodes 已按 SendIpAddrToGuest 规则控制访客 IP 下发：
  // 管理员收到真实 IP，访客仅在后台允许或打码时有值；isPublicIp 会自动过滤打码/私网 IP。
  const providerInfo = useNodeProvider(meta, true);
  const trafficQuery = useTodayTrafficStats([uuid], now, "summary");
  const todayStat = trafficQuery.data?.rows.find((row) => row.uuid === uuid);
  const isReady = Boolean(meta && metrics);

  useEffect(() => {
    if (!isReady) return;
    return onNodeReady?.();
  }, [isReady, onNodeReady, uuid]);

  if (!meta || !metrics) return null;

  const isOnline = metrics.online;
  const uptime = formatUptimeDays(metrics.uptime);
  const hasCycle = metrics.cycleUp != null && metrics.cycleDown != null;
  const hasServerLedger =
    metrics.trafficCycleMode != null && metrics.trafficCycleMode !== "agent";
  const cycleUp = metrics.cycleUp ?? metrics.trafficUp;
  const cycleDown = metrics.cycleDown ?? metrics.trafficDown;
  // 按 traffic_limit_type (max/sum/up/down/min) 归并上下行，和卡片、后端保持一致——
  // 对非 "sum" 节点直接把上下行相加是错的。优先使用 Agent 周期流量，否则兜底开机总流量。
  const trafficUsage = resolveTrafficUsage(
    meta.traffic_limit_type,
    cycleUp,
    cycleDown,
    meta.traffic_limit,
  );
  const cycleDisplay = trafficUsage.unlimited
    ? null
    : resolveTrafficCycleDisplay(
        {
          mode: metrics.trafficCycleMode,
          cycleStart: metrics.trafficCycleStart,
          cycleEnd: metrics.trafficCycleEnd,
        },
        now,
      );
  const lastUpdated =
    metrics.updatedAt > 0 ? TIME_FORMATTER.format(metrics.updatedAt) : "—";
  const trimmedName = meta.name?.trim();
  const panelTitle = trimmedName ? `${trimmedName} 信息` : "实例信息";
  const cpuRating = getCpuBenchmarkRating(meta.cpu_name || "");
  const cpuBenchmarkUrl = getPassMarkCpuLookupUrl(meta.cpu_name || "");
  const cpuRatingTooltip = `参考公开天梯与型号代际的本地近似分级${
    meta.cpu_cores > 0 ? `，不代表当前 ${meta.cpu_cores} vCPU 的实测性能` : ""
  }。${cpuRating.description}`;

  return (
    <InstancePanel
      title={panelTitle}
      titleAction={<InstanceSwitcher currentUuid={uuid} />}
      description={
        isOnline ? undefined : "节点当前离线，以下展示最近一次上报的缓存数据。"
      }
    >
      <div className="instance-info-groups">
        <div className="instance-info-group">
          <div className="instance-info-group-title">系统</div>
          <InfoRow label="状态" value={isOnline ? "在线" : "离线"} />
          <div className="instance-info-item is-stack instance-cpu-item">
            <div className="instance-cpu-head">
              <span className="instance-info-label">CPU</span>
              <a
                href={cpuBenchmarkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="instance-cpu-mark-link"
                title="在 PassMark 查看该 CPU 的公开 CPU Mark 跑分与排行"
              >
                <BarChart3 size={12} strokeWidth={2} />
                <span>CPU Mark 排行</span>
                <ExternalLink size={10} strokeWidth={2} />
              </a>
            </div>
            <div className="instance-info-value">
              {`${meta.cpu_name || "—"}${meta.cpu_cores > 0 ? ` (${meta.cpu_cores} vCPU)` : ""}`}
            </div>
            <div
              className="instance-cpu-rating"
              data-tier={cpuRating.tier}
              title={cpuRatingTooltip}
            >
              <span className="instance-cpu-tier">{cpuRating.tier}</span>
              <div className="instance-cpu-rating-track" aria-hidden>
                <span
                  className="instance-cpu-rating-fill"
                  style={{ width: `${cpuRating.percent}%` }}
                />
              </div>
              <span className="instance-cpu-rating-label">{cpuRating.label}</span>
            </div>
          </div>
          <InfoRow label="架构" value={meta.arch || "—"} />
          <InfoRow label="虚拟化" value={meta.virtualization || "—"} />
          <InfoRow label="显卡" value={meta.gpu_name || "—"} />
          <InfoRow label="操作系统" value={meta.os || "—"} />
        </div>

        <div className="instance-info-group">
          <div className="instance-info-group-title">资源</div>
          <InfoRow label="内存" value={`${formatBytes(metrics.ramUsed)} / ${formatBytes(metrics.ramTotal)}`} />
          <InfoRow
            label="Swap"
            value={
              metrics.swapTotal > 0
                ? `${formatBytes(metrics.swapUsed)} / ${formatBytes(metrics.swapTotal)}`
                : "无"
            }
          />
          <InfoRow label="磁盘" value={`${formatBytes(metrics.diskUsed)} / ${formatBytes(metrics.diskTotal)}`} />
          <InfoRow
            label="负载"
            value={`${metrics.load1.toFixed(2)} | ${metrics.load5.toFixed(2)} | ${metrics.load15.toFixed(2)}`}
          />
          <InfoRow
            label="运行时长"
            value={uptime.unit ? `${uptime.value} ${uptime.unit}` : uptime.value}
          />
        </div>

        <div className="instance-info-group">
          <div className="instance-info-group-title">网络</div>
          <InfoRow
            label="IP"
            value={
              ips.length > 0 ? (
                <IpValueList ips={ips} />
              ) : (
                <span title={isLoggedIn ? undefined : "未开启访客 IP 显示，登录后可查看"}>
                  —
                </span>
              )
            }
          />
          <InfoRow
            label="网络服务商"
            value={
              <span
                className="instance-info-provider"
                title={providerInfo.tooltip}
              >
                {providerInfo.text}
              </span>
            }
          />
          <InfoRow
            label={isOnline ? "实时网络" : "缓存网络"}
            value={`↑ ${formatBytes(metrics.netUp)}/s · ↓ ${formatBytes(metrics.netDown)}/s`}
          />
          <InfoRow label={isOnline ? "最近更新" : "最后上报"} value={lastUpdated} />
          <InfoRow
            label="今日流量"
            value={
              <span className="instance-info-inline-value">
                <span>
                  {formatTodayTrafficValue(
                    todayStat,
                    trafficQuery.isPending,
                    trafficQuery.isError,
                  )}
                </span>
                <button
                  type="button"
                  className={`instance-info-refresh${trafficQuery.isFetching ? " is-spinning" : ""}`}
                  onClick={() => void trafficQuery.refetch()}
                  disabled={trafficQuery.isFetching}
                  aria-busy={trafficQuery.isFetching}
                  aria-label="刷新今日流量"
                  title="刷新今日流量"
                >
                  <RefreshCw size={13} strokeWidth={2.2} />
                </button>
              </span>
            }
          />
          <InfoRow
            label="峰值速度"
            value={formatTodayPeakValue(todayStat, trafficQuery.isPending)}
          />
          <div className="instance-info-item is-stack">
            <div className="instance-info-traffic">
              <div className="instance-info-traffic-head">
                <span className="instance-info-label">
                  {hasCycle || hasServerLedger ? "周期流量" : "总流量"}
                </span>
                <span className="instance-info-value">{`↑ ${formatBytes(cycleUp)} · ↓ ${formatBytes(cycleDown)}`}</span>
              </div>
              <div
                className={`instance-progress-track${trafficUsage.unlimited ? " is-unlimited" : ""}`}
                aria-hidden
              >
                {!trafficUsage.unlimited && (
                  <span
                    className="instance-progress-fill"
                    style={{ width: `${trafficUsage.fraction * 100}%` }}
                  />
                )}
              </div>
              <div
                className="instance-info-traffic-foot"
                title={cycleDisplay?.summary ?? undefined}
              >
                <span className="instance-info-note">
                  {trafficUsage.unlimited
                    ? `${formatBytes(trafficUsage.used)} / ∞`
                    : `${formatBytes(trafficUsage.used)} / ${formatBytes(trafficUsage.limit)}`}
                </span>
                {cycleDisplay?.inlineLabel && (
                  <span className="instance-info-note instance-info-cycle-note">
                    {cycleDisplay.inlineLabel}
                  </span>
                )}
              </div>
              {hasCycle && (
                <span className="instance-info-note">
                  开机累计：↑ {formatBytes(metrics.trafficUp)} · ↓ {formatBytes(metrics.trafficDown)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </InstancePanel>
  );
}

function IpValueList({ ips }: { ips: readonly string[] }) {
  const [copiedIp, setCopiedIp] = useState<string | null>(null);

  useEffect(() => {
    if (!copiedIp) return;
    const timer = window.setTimeout(() => setCopiedIp(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copiedIp]);

  const handleCopy = (ip: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return;
    }
    void navigator.clipboard.writeText(ip).then(() => setCopiedIp(ip)).catch(() => {});
  };

  return (
    <span className="instance-info-ip-list">
      {ips.map((ip) => {
        const canCopy = isPublicIp(ip) || !ip.includes("*");
        const isCopied = copiedIp === ip;
        return (
          <span key={ip} className="instance-info-ip-row">
            <span className="instance-info-ip-text">{ip}</span>
            {canCopy && (
              <button
                type="button"
                className={`instance-info-copy${isCopied ? " is-copied" : ""}`}
                onClick={() => handleCopy(ip)}
                aria-label={isCopied ? "已复制 IP" : `复制 IP ${ip}`}
                title={isCopied ? "已复制" : "复制 IP"}
              >
                {isCopied ? (
                  <Check size={12} strokeWidth={2.4} />
                ) : (
                  <Copy size={12} strokeWidth={2} />
                )}
              </button>
            )}
          </span>
        );
      })}
    </span>
  );
}

function InfoRow({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="instance-info-item">
      <span className="instance-info-label">{label}</span>
      <div className="instance-info-value">{value}</div>
    </div>
  );
}
