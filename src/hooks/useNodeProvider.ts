import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { NodeInfo } from "@/types/komari";
import { isPublicIp } from "@/utils/ipAddress";
import { getCachedIpGeo, lookupIpsGeo, type IpGeo } from "@/utils/ipGeo";
import {
  formatProviderSummary,
  getNodeIpList,
  getProviderMetadataText,
  resolveProviderInfo,
  type ProviderResolveResult,
} from "@/utils/providerInfo";

export interface NodeProviderState {
  provider: ProviderResolveResult | null;
  geo: IpGeo | null;
  loading: boolean;
  text: string;
  tooltip?: string;
}

export function useNodeProvider(
  node: NodeInfo | undefined,
  allowGeoLookup = true,
): NodeProviderState {
  const publicIps = useMemo(() => {
    if (!node || !allowGeoLookup) return [];
    return getNodeIpList(node).filter((ip) => isPublicIp(ip));
  }, [node, allowGeoLookup]);

  const cachedGeo = useMemo<IpGeo | null>(() => {
    for (const ip of publicIps) {
      const hit = getCachedIpGeo(ip);
      if (hit) return hit;
    }
    return null;
  }, [publicIps]);

  const geoQuery = useQuery({
    queryKey: ["node-ip-geo", ...publicIps],
    queryFn: ({ signal }) => lookupIpsGeo(publicIps, { signal }),
    enabled: publicIps.length > 0 && cachedGeo === null,
    initialData: cachedGeo ?? undefined,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const geo = geoQuery.data ?? cachedGeo ?? null;
  const loading = publicIps.length > 0 && geo === null && geoQuery.isFetching;

  const metadataText = useMemo(
    () => (node ? getProviderMetadataText(node) : ""),
    [node],
  );

  const provider = useMemo(
    () =>
      node
        ? resolveProviderInfo({
            metadata: metadataText,
            org: geo?.org,
            asn: geo?.asn,
          })
        : null,
    [node, metadataText, geo?.org, geo?.asn],
  );

  const summary = useMemo(
    () => formatProviderSummary(provider, geo, loading),
    [provider, geo, loading],
  );

  return {
    provider,
    geo,
    loading,
    text: summary.text,
    tooltip: summary.tooltip,
  };
}
