import { describe, expect, it } from "vitest";
import { isPublicIp } from "@/utils/ipAddress";
import {
  formatProviderSummary,
  getNodeIpList,
  getProviderMetadataText,
  resolveProviderInfo,
} from "@/utils/providerInfo";

describe("isPublicIp", () => {
  it("accepts globally routable IPv4 and IPv6 literals", () => {
    expect(isPublicIp("1.1.1.1")).toBe(true);
    expect(isPublicIp("45.32.12.34")).toBe(true);
    expect(isPublicIp("2606:4700:4700::1111")).toBe(true);
  });

  it("rejects private, documentation, and masked IPs", () => {
    expect(isPublicIp("10.0.0.1")).toBe(false);
    expect(isPublicIp("192.168.1.10")).toBe(false);
    expect(isPublicIp("127.0.0.1")).toBe(false);
    expect(isPublicIp("203.0.113.11")).toBe(false);
    expect(isPublicIp("2001:db8::11")).toBe(false);
    expect(isPublicIp("114.114.*.*")).toBe(false);
    expect(isPublicIp("")).toBe(false);
  });
});

describe("providerInfo", () => {
  it("resolves provider from node metadata without IP geo", () => {
    const metadata = getProviderMetadataText({
      name: "Tokyo Vultr Edge",
      public_remark: "",
      remark: "",
      tags: "",
      group: "生产",
      region: "JP",
    });
    const result = resolveProviderInfo({ metadata });
    expect(result?.displayName).toBe("Vultr");
    expect(result?.seller?.source).toBe("metadata");
  });

  it("combines seller from metadata and upstream network from ASN", () => {
    const result = resolveProviderInfo({
      metadata: "HK Akile Lite",
      asn: "AS21859",
      org: "Zenlayer Inc",
    });
    expect(result?.displayName).toBe("Akile / Zenlayer");
    const summary = formatProviderSummary(
      result,
      { asn: "AS21859", org: "Zenlayer Inc", city: "Hong Kong" },
      false,
    );
    expect(summary.text).toBe("Akile / Zenlayer · AS21859");
    expect(summary.tooltip).toContain("位置：Hong Kong");
  });

  it("deduplicates seller and network when they refer to the same provider", () => {
    const result = resolveProviderInfo({
      metadata: "LA DMIT Pro",
      asn: "AS906",
      org: "AS906 DMIT Cloud Services",
    });
    expect(result?.displayName).toBe("DMIT");
  });

  it("falls back to cleaned organization name when ASN/DB do not match", () => {
    const result = resolveProviderInfo({
      metadata: "Custom Node",
      asn: "AS999999",
      org: "AS999999 Example Hosting LLC",
    });
    expect(result?.displayName).toBe("Example Hosting LLC");
  });

  it("formats loading and empty fallback states cleanly", () => {
    expect(formatProviderSummary(null, null, true).text).toBe("识别中…");
    expect(formatProviderSummary(null, null, false).text).toBe("—");
  });

  it("collects deduplicated trimmed IPv4 and IPv6 addresses", () => {
    expect(getNodeIpList({ ipv4: " 1.1.1.1 ", ipv6: "2606:4700::1" })).toEqual([
      "1.1.1.1",
      "2606:4700::1",
    ]);
    expect(getNodeIpList({ ipv4: "", ipv6: "2606:4700::1" })).toEqual([
      "2606:4700::1",
    ]);
    expect(getNodeIpList({ ipv4: "", ipv6: "" })).toEqual([]);
  });
});
