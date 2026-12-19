import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminShell } from "../src/admin/AdminShell";

describe("admin shell tabs", () => {
  it("renders a labelled tablist with roving tab index and tabpanel wiring", () => {
    const html = renderToStaticMarkup(React.createElement(AdminShell));
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Lower League Manager sections"');
    expect(html).toContain('aria-orientation="horizontal"');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('id="llm-admin-tab-panel"');
    expect(html).toContain('aria-controls="llm-admin-tab-panel"');
    expect(html).toContain('id="llm-tab-seasons"');
    expect(html).toMatch(/id="llm-tab-seasons"[^>]*tabindex="0"/);
    expect(html).toMatch(/id="llm-tab-competitions"[^>]*tabindex="-1"/);
    expect(html).toContain('aria-labelledby="llm-tab-seasons"');
  });
});
