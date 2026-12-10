import { describe, expect, it } from "vitest";
import {
  shouldDisplayMultiPingLine,
  shouldRenderHomepagePingBars,
} from "@/hooks/useNodeCardModel";

describe("homepage ping bar visibility", () => {
  it("keeps simulated ping bars visible without a real task binding", () => {
    expect(shouldRenderHomepagePingBars(false, true)).toBe(true);
    expect(shouldRenderHomepagePingBars(false, false)).toBe(false);
    expect(shouldRenderHomepagePingBars(true, false)).toBe(true);
  });
});

describe("multi-ping line visibility", () => {
  it("hides lines that are unassigned or excluded from task clients", () => {
    expect(
      shouldDisplayMultiPingLine({
        client: "node-a",
        isAssigned: false,
        loadState: "ready",
        samples: [],
        lastValue: null,
        loss: null,
      }),
    ).toBe(false);

    expect(
      shouldDisplayMultiPingLine(
        {
          client: "node-b",
          isAssigned: true,
          loadState: "pending",
          samples: [],
          lastValue: null,
          loss: null,
        },
        ["node-a"],
      ),
    ).toBe(false);
  });

  it("hides completed lines with no samples when task client bindings are absent", () => {
    expect(
      shouldDisplayMultiPingLine({
        client: "node-b",
        isAssigned: true,
        loadState: "ready",
        samples: [],
        lastValue: null,
        loss: null,
      }),
    ).toBe(false);
  });

  it("shows lines that have samples, latency/loss data, or explicit client binding", () => {
    expect(
      shouldDisplayMultiPingLine({
        client: "node-a",
        isAssigned: true,
        loadState: "ready",
        samples: [{ time: Date.now(), value: 42 }],
        lastValue: 42,
        loss: 0,
      }),
    ).toBe(true);

    expect(
      shouldDisplayMultiPingLine(
        {
          client: "node-a",
          isAssigned: true,
          loadState: "ready",
          samples: [],
          lastValue: null,
          loss: null,
        },
        ["node-a"],
      ),
    ).toBe(true);
  });
});
