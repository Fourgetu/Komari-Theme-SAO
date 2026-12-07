import type { NodeInfo } from "@/types/komari";
import type { IpGeo } from "@/utils/ipGeo";

export interface ProviderInfo {
  name: string;
}

export type ProviderMatchSource = "metadata" | "asn" | "org" | "fallback-org";

export interface ProviderMatch extends ProviderInfo {
  source: ProviderMatchSource;
  matched?: string;
}

export interface ProviderResolveResult {
  primary: ProviderInfo;
  seller?: ProviderMatch;
  network?: ProviderMatch;
  displayName: string;
  tooltipLines: string[];
}

interface ProviderEntry extends ProviderInfo {
  keywords: string[];
}

export interface ProviderResolveInput {
  metadata?: string;
  org?: string;
  asn?: string;
}

const COMPANY_SUFFIX_REGEX =
  /\b(?:llc|ltd|limited|inc|incorporated|gmbh|sas|bv|bhd|co|corp|corporation|company|pte|plc|sa|srl|sro|oy|ab|ag|kg|pte\s*ltd|co\s*ltd)\b/g;
const ASN_PREFIX_REGEX = /^AS\d+\s*/i;
const NON_ALNUM_REGEX = /[^a-z0-9\p{Script=Han}]+/gu;
const SPACE_REGEX = /\s+/g;
const ASN_DIGITS_REGEX = /\d+/;

const PROVIDER_DB: readonly ProviderEntry[] = [
  { keywords: ["vultr", "choopa", "constant"], name: "Vultr" },
  { keywords: ["linode", "akamai"], name: "Akamai (Linode)" },
  { keywords: ["digitalocean", "digital ocean"], name: "DigitalOcean" },
  { keywords: ["amazon", "aws", "amazon web services"], name: "Amazon AWS" },
  { keywords: ["google cloud", "google", "gcp"], name: "Google Cloud" },
  { keywords: ["microsoft", "azure"], name: "Microsoft Azure" },
  { keywords: ["cloudflare"], name: "Cloudflare" },
  { keywords: ["hetzner"], name: "Hetzner" },
  { keywords: ["ovh", "ovhcloud"], name: "OVHcloud" },
  { keywords: ["contabo"], name: "Contabo" },
  { keywords: ["oracle"], name: "Oracle Cloud" },
  { keywords: ["ibm", "softlayer"], name: "IBM Cloud" },
  { keywords: ["scaleway", "iliad", "online sas"], name: "Scaleway" },
  { keywords: ["tencent", "qcloud", "腾讯云"], name: "腾讯云" },
  { keywords: ["alibaba", "aliyun", "阿里云"], name: "阿里云" },
  { keywords: ["huawei", "华为云"], name: "华为云" },
  { keywords: ["china mobile", "cmi"], name: "China Mobile (CMI)" },
  { keywords: ["china unicom", "unicom", "cuii"], name: "China Unicom" },
  { keywords: ["china telecom", "chinanet", "ctg"], name: "China Telecom" },
  { keywords: ["clawcloud", "claw cloud"], name: "ClawCloud" },
  { keywords: ["racknerd", "rack nerd"], name: "RackNerd" },
  {
    keywords: ["greencloud", "green cloud", "greencloudvps"],
    name: "GreenCloudVPS",
  },
  { keywords: ["hosthatch", "host hatch"], name: "HostHatch" },
  { keywords: ["hostdare", "host dare"], name: "HostDare" },
  { keywords: ["virmach", "vir mach"], name: "VirMach" },
  { keywords: ["servarica"], name: "Servarica" },
  { keywords: ["bytevirt", "byte virt"], name: "ByteVirt" },
  { keywords: ["spartanhost", "spartan host"], name: "SpartanHost" },
  { keywords: ["lightnode", "light node"], name: "LightNode" },
  { keywords: ["netcup"], name: "Netcup" },
  { keywords: ["time4vps", "time 4 vps"], name: "Time4VPS" },
  { keywords: ["aeza"], name: "Aeza" },
  { keywords: ["pq.hosting", "pqhosting", "pq hosting"], name: "PQ.Hosting" },
  {
    keywords: ["xtom", "x tom", "v.ps", "vps.hosting"],
    name: "V.PS (xTom)",
  },
  { keywords: ["dmit"], name: "DMIT" },
  { keywords: ["akile"], name: "Akile" },
  { keywords: ["misaka"], name: "Misaka" },
  { keywords: ["cloudie"], name: "Cloudie" },
  {
    keywords: ["gigsgigscloud", "gigsgigs", "gigs gigs cloud"],
    name: "GigsGigsCloud",
  },
  {
    keywords: ["evolution host", "evolutionhost"],
    name: "Evolution Host",
  },
  { keywords: ["nexusbytes", "nexus bytes"], name: "NexusBytes" },
  { keywords: ["hostslick", "host slick"], name: "HostSlick" },
  { keywords: ["frantech", "buyvm", "buy vm"], name: "BuyVM" },
  {
    keywords: ["bandwagonhost", "bandwagon host", "it7"],
    name: "BandwagonHost",
  },
  { keywords: ["colocrossing", "colo crossing"], name: "ColoCrossing" },
  { keywords: ["path.net", "pathnet"], name: "Path.net" },
  { keywords: ["alice networks", "alice"], name: "Alice Networks" },
  { keywords: ["psychz"], name: "Psychz Networks" },
  { keywords: ["m247"], name: "M247" },
  { keywords: ["zenlayer"], name: "Zenlayer" },
  { keywords: ["leaseweb"], name: "Leaseweb" },
  { keywords: ["g-core", "gcore"], name: "Gcore" },
  { keywords: ["kamatera"], name: "Kamatera" },
  { keywords: ["clouvider"], name: "Clouvider" },
  { keywords: ["interserver", "inter server"], name: "InterServer" },
  { keywords: ["cloudcone", "cloud cone"], name: "CloudCone" },
  { keywords: ["crunchbits", "crunch bits"], name: "Crunchbits" },
  { keywords: ["alphavps", "alpha vps"], name: "AlphaVPS" },
  { keywords: ["webhorizon", "web horizon"], name: "WebHorizon" },
  { keywords: ["terrahost", "terra host"], name: "TerraHost" },
  { keywords: ["advin", "advin servers"], name: "Advin Servers" },
  { keywords: ["datapacket", "data packet"], name: "DataPacket" },
  { keywords: ["hivelocity", "hive velocity"], name: "Hivelocity" },
  { keywords: ["worldstream", "world stream"], name: "WorldStream" },
  { keywords: ["hostpapa"], name: "HostPapa" },
  { keywords: ["hytron", "hinet"], name: "Hytron" },
  {
    keywords: ["hurricane electric", "he.net"],
    name: "Hurricane Electric",
  },
];

const ASN_PROVIDER_DB: Readonly<Record<string, ProviderInfo>> = {
  AS36352: { name: "ColoCrossing" },
  AS53667: { name: "FranTech (BuyVM)" },
  AS20473: { name: "Vultr (Choopa)" },
  AS14061: { name: "DigitalOcean" },
  AS24940: { name: "Hetzner" },
  AS16276: { name: "OVHcloud" },
  AS63949: { name: "Akamai (Linode)" },
  AS13335: { name: "Cloudflare" },
  AS51167: { name: "Contabo" },
  AS9009: { name: "M247" },
  AS8100: { name: "ColoCrossing" },
  AS35916: { name: "Multacom" },
  AS60068: { name: "Datacamp" },
  AS62240: { name: "Clouvider" },
  AS47890: { name: "UNMANAGED LTD" },
  AS212027: { name: "YxVM" },
  AS16509: { name: "Amazon AWS" },
  AS15169: { name: "Google Cloud" },
  AS8075: { name: "Microsoft Azure" },
  AS31898: { name: "Oracle Cloud" },
  AS45102: { name: "阿里云" },
  AS37963: { name: "阿里云" },
  AS132203: { name: "腾讯云" },
  AS45090: { name: "腾讯云" },
  AS25820: { name: "BandwagonHost (IT7)" },
  AS906: { name: "DMIT" },
  AS54574: { name: "DMIT" },
  AS21859: { name: "Zenlayer" },
  AS3258: { name: "V.PS (xTom)" },
};

const SOURCE_LABELS: Record<ProviderMatchSource, string> = {
  metadata: "节点名称 / 备注 / 标签",
  asn: "ASN 映射",
  org: "IP 组织名",
  "fallback-org": "原始组织名",
};

interface NormalizedText {
  spaced: string;
  compact: string;
}

const NORMALIZED_TEXT_CACHE_LIMIT = 1000;
const RESOLVE_CACHE_LIMIT = 800;
const normalizedTextCache = new Map<string, NormalizedText>();
const resolveCache = new Map<string, ProviderResolveResult | null>();

function setBoundedCacheValue<K, V>(
  cache: Map<K, V>,
  key: K,
  value: V,
  limit: number,
): void {
  if (cache.size >= limit) {
    const firstKey = cache.keys().next().value as K | undefined;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, value);
}

function normalizeText(value: string): NormalizedText {
  const cached = normalizedTextCache.get(value);
  if (cached) return cached;

  const spaced = value
    .normalize("NFKC")
    .replace(ASN_PREFIX_REGEX, "")
    .toLowerCase()
    .replace(NON_ALNUM_REGEX, " ")
    .replace(COMPANY_SUFFIX_REGEX, " ")
    .replace(SPACE_REGEX, " ")
    .trim();
  const normalized = { spaced, compact: spaced.replace(SPACE_REGEX, "") };
  setBoundedCacheValue(
    normalizedTextCache,
    value,
    normalized,
    NORMALIZED_TEXT_CACHE_LIMIT,
  );
  return normalized;
}

function matchesKeyword(text: NormalizedText, keyword: string): boolean {
  const normalizedKeyword = normalizeText(keyword);
  return Boolean(
    (normalizedKeyword.spaced &&
      text.spaced.includes(normalizedKeyword.spaced)) ||
      (normalizedKeyword.compact &&
        text.compact.includes(normalizedKeyword.compact)),
  );
}

function normalizeAsn(asn?: string): string {
  const digits = asn?.match(ASN_DIGITS_REGEX)?.[0];
  return digits ? `AS${digits}` : "";
}

function isSameProvider(
  a?: ProviderInfo | null,
  b?: ProviderInfo | null,
): boolean {
  if (!a || !b) return false;
  return normalizeText(a.name).compact === normalizeText(b.name).compact;
}

function detectProviderInEntries(
  text: string,
  entries: readonly ProviderEntry[],
  source: ProviderMatchSource,
): ProviderMatch | null {
  if (!text.trim()) return null;

  const normalized = normalizeText(text);
  if (!normalized.spaced) return null;

  for (const provider of entries) {
    const matched = provider.keywords.find((keyword) =>
      matchesKeyword(normalized, keyword),
    );
    if (matched) return { name: provider.name, source, matched };
  }

  return null;
}

export function detectProvider(text: string): ProviderMatch | null {
  return detectProviderInEntries(text, PROVIDER_DB, "metadata");
}

export function detectProviderByAsn(asn?: string): ProviderMatch | null {
  const key = normalizeAsn(asn);
  const provider = key ? ASN_PROVIDER_DB[key] : null;
  return provider ? { ...provider, source: "asn", matched: key } : null;
}

export function cleanProviderOrg(org: string): string {
  return org.replace(ASN_PREFIX_REGEX, "").trim();
}

export function getProviderMetadataText(
  node: Pick<
    NodeInfo,
    "name" | "public_remark" | "remark" | "tags" | "group" | "region"
  >,
): string {
  return [
    node.name,
    node.public_remark,
    node.remark,
    node.tags,
    node.group,
    node.region,
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");
}

export function getNodeIpList(
  node: Pick<NodeInfo, "ipv4" | "ipv6">,
): string[] {
  const ips: string[] = [];
  const ipv4 = node.ipv4?.trim();
  const ipv6 = node.ipv6?.trim();
  if (ipv4) ips.push(ipv4);
  if (ipv6 && ipv6 !== ipv4) ips.push(ipv6);
  return ips;
}

export function resolveProviderInfo(
  input: ProviderResolveInput,
): ProviderResolveResult | null {
  const cacheKey = [
    input.metadata ?? "",
    input.org ?? "",
    input.asn ?? "",
  ].join("\u0000");
  if (resolveCache.has(cacheKey)) {
    return resolveCache.get(cacheKey) ?? null;
  }

  const seller = input.metadata ? detectProvider(input.metadata) : null;
  const byAsn = detectProviderByAsn(input.asn);
  const byOrg = input.org
    ? detectProviderInEntries(input.org, PROVIDER_DB, "org")
    : null;
  const fallbackOrg = input.org
    ? (() => {
        const orgName = cleanProviderOrg(input.org);
        return orgName
          ? { name: orgName, source: "fallback-org" as const }
          : null;
      })()
    : null;
  const network = byAsn ?? byOrg ?? fallbackOrg;
  const primary = seller ?? network;

  if (!primary) {
    setBoundedCacheValue(resolveCache, cacheKey, null, RESOLVE_CACHE_LIMIT);
    return null;
  }

  const shouldShowNetwork =
    Boolean(seller && network) && !isSameProvider(seller, network);
  const displayName =
    shouldShowNetwork && seller && network
      ? `${seller.name} / ${network.name}`
      : primary.name;
  const tooltipLines: string[] = [];

  if (seller) {
    tooltipLines.push(`厂商：${seller.name}`);
    tooltipLines.push(
      `来源：${SOURCE_LABELS[seller.source]}${seller.matched ? `（${seller.matched}）` : ""}`,
    );
  }
  if (network && (!seller || shouldShowNetwork)) {
    tooltipLines.push(`网络：${network.name}`);
  }
  if (input.asn) {
    tooltipLines.push(`ASN：${input.asn}`);
  }
  if (input.org) {
    tooltipLines.push(`Org：${cleanProviderOrg(input.org)}`);
  }

  const result: ProviderResolveResult = {
    primary,
    seller: seller ?? undefined,
    network: network ?? undefined,
    displayName,
    tooltipLines,
  };
  setBoundedCacheValue(resolveCache, cacheKey, result, RESOLVE_CACHE_LIMIT);
  return result;
}

export function formatProviderSummary(
  provider: ProviderResolveResult | null,
  geo: IpGeo | null,
  loading: boolean,
): { text: string; tooltip?: string } {
  const parts: string[] = [];
  if (provider?.displayName) {
    parts.push(provider.displayName);
  }
  if (geo?.asn) {
    parts.push(geo.asn);
  }

  if (parts.length === 0) {
    return { text: loading ? "识别中…" : "—" };
  }

  const tooltipLines = [...(provider?.tooltipLines ?? [])];
  if (geo?.city) {
    tooltipLines.push(`位置：${geo.city}`);
  }

  return {
    text: parts.join(" · "),
    tooltip: tooltipLines.length > 0 ? tooltipLines.join("\n") : undefined,
  };
}
