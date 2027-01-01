import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  formatOfflineDate,
  formatOfflineDateTime,
  NodeOfflineOverlay,
  resolveOfflineTimestamp,
} from "@/components/node/NodeOfflineOverlay";

describe("NodeOfflineOverlay", () => {
  it("prefers realtime updatedAt and falls back to metadata updated_at", () => {
    const sample = Date.UTC(2026, 11, 25, 8, 30, 0);
    expect(resolveOfflineTimestamp(sample, "2026-12-01T00:00:00Z")).toBe(sample);
    expect(resolveOfflineTimestamp(0, "2026-12-20T06:00:00Z")).toBe(
      Date.parse("2026-12-20T06:00:00Z"),
    );
  });

  it("ignores Go zero-time and invalid placeholders", () => {
    expect(resolveOfflineTimestamp(0, "0001-01-01T00:00:00Z")).toBeNull();
    expect(resolveOfflineTimestamp(0, "")).toBeNull();
    expect(resolveOfflineTimestamp(-100, "invalid")).toBeNull();
  });

  it("renders formatted offline date badge and full timestamp tooltip", () => {
    const localTs = new Date(2026, 11, 28, 14, 5, 9).getTime();
    expect(formatOfflineDate(localTs)).toBe("2026-12-28");
    expect(formatOfflineDateTime(localTs)).toBe("2026-12-28 14:05:09");

    const html = renderToStaticMarkup(
      <NodeOfflineOverlay updatedAt={localTs} metaUpdatedAt="" />,
    );
    expect(html).toContain("离线时间：2026-12-28");
    expect(html).toContain("最后上报：2026-12-28 14:05:09");
  });

  it("falls back to generic offline text when timestamp is unavailable", () => {
    const html = renderToStaticMarkup(
      <NodeOfflineOverlay updatedAt={0} metaUpdatedAt="0001-01-01T00:00:00Z" />,
    );
    expect(html).toContain("已离线");
    expect(html).not.toContain("0001-01-01");
  });
});
