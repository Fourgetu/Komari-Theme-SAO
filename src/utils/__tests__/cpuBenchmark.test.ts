import { describe, expect, it } from "vitest";
import {
  getCpuBenchmarkRating,
  getPassMarkCpuLookupUrl,
  normalizeCpuBenchmarkQuery,
} from "@/utils/cpuBenchmark";

describe("cpuBenchmark", () => {
  it("normalizes trademarks, core suffixes, and frequency for lookup URLs", () => {
    expect(
      normalizeCpuBenchmarkQuery("Intel(R) Xeon(R) CPU E5-2683 v4 @ 2.10GHz"),
    ).toBe("Intel Xeon E5-2683 v4");
    expect(
      getPassMarkCpuLookupUrl("Intel(R) Xeon(R) CPU E5-2683 v4 @ 2.10GHz"),
    ).toBe(
      "https://www.cpubenchmark.net/cpu_lookup.php?cpu=Intel%20Xeon%20E5-2683%20v4",
    );
    expect(getPassMarkCpuLookupUrl("")).toBe(
      "https://www.cpubenchmark.net/cpu-list/all",
    );
  });

  it("rates common server, consumer, ARM, and virtual CPUs accurately", () => {
    expect(
      getCpuBenchmarkRating("Intel(R) Xeon(R) CPU E5-2683 v4 @ 2.10GHz"),
    ).toMatchObject({
      tier: "C",
      label: "入门服务器级",
      percent: 38,
    });

    expect(
      getCpuBenchmarkRating("AMD EPYC 9654 96-Core Processor"),
    ).toMatchObject({
      tier: "S",
      label: "旗舰服务器级",
      percent: 92,
    });

    expect(getCpuBenchmarkRating("AMD EPYC 7763")).toMatchObject({
      tier: "A",
      label: "高端服务器级",
      percent: 76,
    });

    expect(getCpuBenchmarkRating("Intel Xeon Gold 6338")).toMatchObject({
      tier: "A",
      label: "高端服务器级",
      percent: 76,
    });

    expect(getCpuBenchmarkRating("AMD Ryzen 9 7950X")).toMatchObject({
      tier: "S",
      label: "旗舰消费级",
      percent: 92,
    });

    expect(getCpuBenchmarkRating("Ampere Altra")).toMatchObject({
      tier: "B",
      label: "云原生 ARM 级",
      percent: 58,
    });

    expect(getCpuBenchmarkRating("QEMU Virtual CPU version 2.5+")).toMatchObject({
      tier: "D",
      label: "虚拟化通用",
      percent: 20,
    });

    expect(getCpuBenchmarkRating("")).toMatchObject({
      tier: "?",
      label: "未收录",
      percent: 0,
    });
  });
});
