import * as React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { ChartStyle } from "./chart";

describe("ChartStyle CSS sanitization", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders valid CSS color tokens and sanitizes id/key", () => {
    const { container } = render(
      <ChartStyle
        id='chart-1"]{body{display:none}}'
        config={{
          "sales;bad": { color: "#10b981" },
          revenue: { color: "hsl(var(--chart-1) / 0.8)" },
          profit: { color: "oklch(0.7 0.15 145)" },
          accent: { color: "rebeccapurple" },
        }}
      />
    );
    const css = container.querySelector("style")?.innerHTML ?? "";
    expect(css).toContain("[data-chart=chart-1bodydisplaynone]");
    expect(css).toContain("--color-salesbad: #10b981;");
    expect(css).toContain("--color-revenue: hsl(var(--chart-1) / 0.8);");
    expect(css).toContain("--color-profit: oklch(0.7 0.15 145);");
    expect(css).toContain("--color-accent: rebeccapurple;");
    expect(css).not.toContain('"]');
  });

  it("rejects unsafe color payloads containing injection vectors", () => {
    const { container } = render(
      <ChartStyle
        id="safe-chart"
        config={{
          a: { color: "red; background: url(https://evil.example/x)" },
          b: { color: "blue} body { display: none" },
          c: { color: "</style><script>alert(1)</script>" },
          d: { color: "url(javascript:alert(1))" },
        }}
      />
    );
    const css = container.querySelector("style")?.innerHTML ?? "";
    expect(css).not.toContain("--color-a");
    expect(css).not.toContain("--color-b");
    expect(css).not.toContain("--color-c");
    expect(css).not.toContain("--color-d");
    expect(css).not.toContain("url(");
    expect(css).not.toContain("<script>");
  });
});
