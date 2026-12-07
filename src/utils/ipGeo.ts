import { isPublicIp } from "@/utils/ipAddress";

export interface IpGeo {
  lat?: number;
  lng?: number;
  city?: string;
  countryCode?: string;
  /** ASN 组织 / ISP 名称（用于识别网络服务商/厂商） */
  org?: string;
  /** AS 号，如 "AS20473" */
  asn?: string;
}

export const DEFAULT_IP_GEO_PROVIDER_URLS: readonly string[] = [
  "https://api.ip.sb/geoip/{ip}",
  "https://ipinfo.io/{ip}/json",
  "https://ipwho.is/{ip}",
  "https://ipapi.co/{ip}/json/",
];

const CACHE_PREFIX = "komari-theme-sao:ipgeo";
const CACHE_VERSION = 1;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天
const NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 分钟
const IP_GEO_TIMEOUT_MS = 5_000;
const PROVIDER_BACKOFF_BASE_MS = 60 * 1000;
const PROVIDER_BACKOFF_MAX_MS = 30 * 60 * 1000;
const ASN_ORG_PREFIX_REGEX = /^AS\d+/i;

interface CacheEntry {
  version: number;
  updatedAt: number;
  geo: IpGeo | null;
  negative?: boolean;
}

interface ProviderState {
  failures: number;
  blockedUntil: number;
}

type ProviderLookup = (
  ip: string,
  signal?: AbortSignal,
) => Promise<IpGeo | null>;

interface ProviderEntry {
  id: string;
  lookup: ProviderLookup;
}

function cacheKey(ip: string): string {
  return `${CACHE_PREFIX}:v${CACHE_VERSION}:${ip}`;
}

function hasUsableGeo(geo: unknown): geo is IpGeo {
  if (!geo || typeof geo !== "object") return false;
  const g = geo as Record<string, unknown>;
  const hasOrgOrAsn =
    (typeof g.org === "string" && g.org.trim().length > 0) ||
    (typeof g.asn === "string" && g.asn.trim().length > 0);
  const hasCoords =
    typeof g.lat === "number" &&
    Number.isFinite(g.lat) &&
    g.lat >= -90 &&
    g.lat <= 90 &&
    typeof g.lng === "number" &&
    Number.isFinite(g.lng) &&
    g.lng >= -180 &&
    g.lng <= 180 &&
    !(g.lat === 0 && g.lng === 0);
  return hasOrgOrAsn || hasCoords;
}

function readCache(ip: string): { geo: IpGeo | null; negative: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(cacheKey(ip));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (parsed.version !== CACHE_VERSION) return null;

    const ttl = parsed.negative ? NEGATIVE_CACHE_TTL_MS : CACHE_TTL_MS;
    if (Date.now() - parsed.updatedAt > ttl) return null;

    if (parsed.negative) return { geo: null, negative: true };
    if (!hasUsableGeo(parsed.geo)) return null;
    return { geo: parsed.geo, negative: false };
  } catch {
    return null;
  }
}

function writeCacheEntry(ip: string, entry: CacheEntry): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(cacheKey(ip), JSON.stringify(entry));
  } catch {
    // 忽略隐私模式或配额限制导致的写盘失败
  }
}

function toFinite(value: unknown): number | undefined {
  const n =
    typeof value === "string" ? Number.parseFloat(value) : (value as number);
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

function pickString(...values: unknown[]): string | undefined {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function normalizeAsnField(raw: unknown): string | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return `AS${Math.trunc(raw)}`;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const match = trimmed.match(/^(?:AS)?(\d+)$/i);
    if (match) return `AS${match[1]}`;
    const prefix = trimmed.match(ASN_ORG_PREFIX_REGEX)?.[0];
    if (prefix) return prefix.toUpperCase();
  }
  return undefined;
}

async function safeJson(
  response: Response,
): Promise<Record<string, unknown> | null> {
  try {
    const data = await response.json();
    return data && typeof data === "object"
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  externalSignal?: AbortSignal,
  timeoutMs = IP_GEO_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onAbort, { once: true });
    }
  }
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}

function encodeIp(ip: string): string {
  return encodeURIComponent(ip.trim());
}

const fromIpSb: ProviderLookup = async (ip, signal) => {
  const res = await fetchWithTimeout(
    `https://api.ip.sb/geoip/${encodeIp(ip)}`,
    signal,
  );
  if (!res.ok) return null;
  const d = await safeJson(res);
  if (!d) return null;
  const geo: IpGeo = {
    lat: toFinite(d.latitude),
    lng: toFinite(d.longitude),
    city: pickString(d.city, d.region, d.country),
    countryCode: pickString(d.country_code),
    org: pickString(d.organization, d.asn_organization, d.isp),
    asn: normalizeAsnField(d.asn),
  };
  return hasUsableGeo(geo) ? geo : null;
};

const fromIpinfo: ProviderLookup = async (ip, signal) => {
  const res = await fetchWithTimeout(
    `https://ipinfo.io/${encodeIp(ip)}/json`,
    signal,
  );
  if (!res.ok) return null;
  const d = await safeJson(res);
  if (!d) return null;
  const [latStr, lngStr] =
    typeof d.loc === "string" ? d.loc.split(",") : [undefined, undefined];
  const org = pickString(d.org);
  const geo: IpGeo = {
    lat: toFinite(latStr),
    lng: toFinite(lngStr),
    city: pickString(d.city, d.region),
    countryCode: pickString(d.country),
    org,
    asn: normalizeAsnField(org),
  };
  return hasUsableGeo(geo) ? geo : null;
};

const fromIpwhois: ProviderLookup = async (ip, signal) => {
  const res = await fetchWithTimeout(`https://ipwho.is/${encodeIp(ip)}`, signal);
  if (!res.ok) return null;
  const d = await safeJson(res);
  if (!d || d.success === false) return null;
  const conn = (d.connection ?? {}) as Record<string, unknown>;
  const geo: IpGeo = {
    lat: toFinite(d.latitude),
    lng: toFinite(d.longitude),
    city: pickString(d.city, d.region, d.country),
    countryCode: pickString(d.country_code),
    org: pickString(conn.org, conn.isp),
    asn: normalizeAsnField(conn.asn),
  };
  return hasUsableGeo(geo) ? geo : null;
};

const fromIpapiCo: ProviderLookup = async (ip, signal) => {
  const res = await fetchWithTimeout(
    `https://ipapi.co/${encodeIp(ip)}/json/`,
    signal,
  );
  if (!res.ok) return null;
  const d = await safeJson(res);
  if (!d || d.error === true) return null;
  const geo: IpGeo = {
    lat: toFinite(d.latitude),
    lng: toFinite(d.longitude),
    city: pickString(d.city, d.region, d.country_name),
    countryCode: pickString(d.country_code),
    org: pickString(d.org),
    asn: normalizeAsnField(d.asn),
  };
  return hasUsableGeo(geo) ? geo : null;
};

const PROVIDERS: readonly ProviderEntry[] = [
  { id: "ip.sb", lookup: fromIpSb },
  { id: "ipinfo.io", lookup: fromIpinfo },
  { id: "ipwho.is", lookup: fromIpwhois },
  { id: "ipapi.co", lookup: fromIpapiCo },
];

const providerStates = new Map<string, ProviderState>();
const inflight = new Map<string, Promise<IpGeo | null>>();
const memoryGeoCache = new Map<string, IpGeo>();

function orderedProviders(): ProviderEntry[] {
  const now = Date.now();
  const available = PROVIDERS.filter(
    (p) => (providerStates.get(p.id)?.blockedUntil ?? 0) <= now,
  );
  return available.length > 0 ? [...available] : [...PROVIDERS];
}

function markProviderSuccess(id: string): void {
  providerStates.delete(id);
}

function markProviderFailure(id: string): void {
  const current = providerStates.get(id) ?? { failures: 0, blockedUntil: 0 };
  const failures = current.failures + 1;
  const backoff = Math.min(
    PROVIDER_BACKOFF_BASE_MS * 2 ** Math.min(failures - 1, 5),
    PROVIDER_BACKOFF_MAX_MS,
  );
  providerStates.set(id, { failures, blockedUntil: Date.now() + backoff });
}

export function getCachedIpGeo(ip: string | undefined): IpGeo | null {
  const normalizedIp = ip?.trim();
  if (!normalizedIp) return null;

  const mem = memoryGeoCache.get(normalizedIp);
  if (mem) return mem;

  const cached = readCache(normalizedIp);
  if (cached && !cached.negative && cached.geo) {
    memoryGeoCache.set(normalizedIp, cached.geo);
    return cached.geo;
  }
  return null;
}

export async function lookupIpGeo(
  ip: string,
  options: { bypassNegativeCache?: boolean; signal?: AbortSignal } = {},
): Promise<IpGeo | null> {
  const normalizedIp = ip.trim();
  if (!isPublicIp(normalizedIp)) return null;

  const cached = readCache(normalizedIp);
  if (cached && (!cached.negative || !options.bypassNegativeCache)) {
    if (cached.geo) memoryGeoCache.set(normalizedIp, cached.geo);
    return cached.geo;
  }

  const existing = inflight.get(normalizedIp);
  if (existing) return existing;

  const task = (async () => {
    for (const provider of orderedProviders()) {
      if (options.signal?.aborted) return null;
      try {
        const geo = await provider.lookup(normalizedIp, options.signal);
        if (geo && hasUsableGeo(geo)) {
          markProviderSuccess(provider.id);
          memoryGeoCache.set(normalizedIp, geo);
          writeCacheEntry(normalizedIp, {
            version: CACHE_VERSION,
            updatedAt: Date.now(),
            geo,
          });
          return geo;
        }
        markProviderFailure(provider.id);
      } catch {
        if (options.signal?.aborted) return null;
        markProviderFailure(provider.id);
      }
    }

    if (!options.signal?.aborted) {
      writeCacheEntry(normalizedIp, {
        version: CACHE_VERSION,
        updatedAt: Date.now(),
        geo: null,
        negative: true,
      });
    }
    return null;
  })();

  inflight.set(normalizedIp, task);
  try {
    return await task;
  } finally {
    inflight.delete(normalizedIp);
  }
}

export async function lookupIpsGeo(
  ips: readonly string[],
  options: { bypassNegativeCache?: boolean; signal?: AbortSignal } = {},
): Promise<IpGeo | null> {
  for (const ip of ips) {
    if (options.signal?.aborted) return null;
    const geo = await lookupIpGeo(ip, options);
    if (geo) return geo;
  }
  return null;
}

export function resetIpGeoCachesForTest(): void {
  memoryGeoCache.clear();
  inflight.clear();
  providerStates.clear();
}
