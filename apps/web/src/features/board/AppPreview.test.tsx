import { render, screen } from "@testing-library/react";
import fc from "fast-check";
import { AppPreview, iframeSandboxIsScriptsOnly } from "./AppPreview";

describe("AppPreview", () => {
  it("sandboxes the example iframe to scripts only", () => {
    render(<AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="light" />);
    const frame = screen.getByTitle("Example app preview");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("src")).toBe("/runner/examples/kiln?theme=light");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-top-navigation");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-popups");
  });

  it("appends only the allowlisted theme query", () => {
    const { rerender } = render(
      <AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="dark" />,
    );
    expect(screen.getByTitle("Example app preview").getAttribute("src")).toBe("/runner/examples/kiln?theme=dark");
    rerender(<AppPreview src="/runner/examples/month" title="Example app preview" appearance="light" />);
    const frame = screen.getByTitle("Example app preview");
    expect(frame.getAttribute("src")).toBe("/runner/examples/month?theme=light");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-top-navigation");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-popups");
  });

  it("accepts only the allow-scripts iframe sandbox token", () => {
    expect(iframeSandboxIsScriptsOnly("allow-scripts")).toBe(true);
    expect(iframeSandboxIsScriptsOnly(null)).toBe(false);
    expect(iframeSandboxIsScriptsOnly("")).toBe(false);
    expect(iframeSandboxIsScriptsOnly("allow-scripts allow-same-origin")).toBe(false);
    expect(iframeSandboxIsScriptsOnly("allow-same-origin")).toBe(false);
    render(<AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="light" />);
    expect(iframeSandboxIsScriptsOnly(screen.getByTitle("Example app preview").getAttribute("sandbox"))).toBe(true);
  });

  it("treats only the exact allow-scripts sandbox as scripts-only", () => {
    fc.assert(
      fc.property(fc.option(fc.string(), { nil: null }), (sandbox) => {
        const tokens = (sandbox ?? "")
          .split(/\s+/)
          .map((token) => token.trim())
          .filter(Boolean);
        return iframeSandboxIsScriptsOnly(sandbox) === (tokens.length === 1 && tokens[0] === "allow-scripts");
      }),
    );
  });
});
