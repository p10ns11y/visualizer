import { render, screen } from "@testing-library/react";
import { AppPreview } from "./AppPreview";

describe("AppPreview", () => {
  it("sandboxes the example iframe to scripts only", () => {
    render(<AppPreview src="/runner/examples/kiln" title="Example app preview" />);
    const frame = screen.getByTitle("Example app preview");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("src")).toBe("/runner/examples/kiln");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-top-navigation");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-popups");
  });
});
