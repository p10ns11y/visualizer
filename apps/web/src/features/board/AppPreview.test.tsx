import type { PreviewSource } from "@p10ns11y/sdk";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { AppPreview, iframeSandboxIsScriptsOnly, splitMiddleAddress } from "./AppPreview";

afterEach(() => {
  cleanup();
});

describe("AppPreview", () => {
  it("sandboxes the example iframe to scripts only inside Preview browser chrome", () => {
    render(<AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="light" />);
    const preview = screen.getByRole("region", { name: "Preview" });
    expect(preview.tagName).toBe("SECTION");
    expect(preview.querySelectorAll("[aria-live='polite']")).toHaveLength(1);
    expect(within(preview).getByRole("status", { name: "Preview status" }).getAttribute("aria-live")).toBe("polite");

    const address = within(preview).getByLabelText("Preview address");
    expect(address.tagName).toBe("OUTPUT");
    expect(address.textContent).toBe("/runner/examples/kiln");
    expect(address.textContent).not.toBe("index");

    expect(within(preview).getByText("Example")).toBeTruthy();

    const frame = screen.getByTitle("Example app preview");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("src")).toBe("/runner/examples/kiln?theme=light");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-top-navigation");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-popups");
  });

  it("names the iframe from the active PreviewSource when title is omitted", () => {
    const source: PreviewSource = { tier: "example", path: "/runner/examples/kiln", label: "Kiln & Co." };
    render(<AppPreview source={source} appearance="light" />);
    const frame = screen.getByTitle("Preview: Example, /runner/examples/kiln");
    expect(frame.getAttribute("src")).toBe("/runner/examples/kiln?theme=light");
    expect(screen.getByLabelText("Preview address").textContent).toBe("/runner/examples/kiln");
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

  it("updates the address bar only on same-frame null-origin route messages and drops real origins (IC-03)", async () => {
    const source: PreviewSource = { tier: "example", path: "/runner/examples/kiln", label: "Kiln & Co." };
    render(<AppPreview source={source} appearance="light" />);
    const frame = screen.getByTitle("Preview: Example, /runner/examples/kiln") as HTMLIFrameElement;

    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "PREVIEW_ROUTE", path: "/spoofed" },
        origin: "https://evil.example",
        source: frame.contentWindow,
      }),
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "PREVIEW_ROUTE", path: "/spoofed-local" },
        origin: "http://127.0.0.1:4317",
        source: frame.contentWindow,
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByLabelText("Preview address").textContent).toBe("/runner/examples/kiln");

    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "PREVIEW_ROUTE", path: "#shop", title: "Kiln Shop" },
        origin: "null",
        source: frame.contentWindow,
      }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText("Preview address").textContent).toBe("/runner/examples/kiln#shop");
    });
    expect(screen.getByTitle("Preview: Example, /runner/examples/kiln#shop")).toBeTruthy();
  });

  it("reloads the preview, announces status politely, switches source via menuitemradio, and closes on Escape", async () => {
    const user = userEvent.setup();
    const sources: PreviewSource[] = [
      { tier: "example", path: "/runner/examples/kiln", label: "Kiln & Co." },
      { tier: "example", path: "/runner/examples/month", label: "Monthbook" },
    ];
    render(<AppPreview source={sources[0]} sources={sources} appearance="light" />);

    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(screen.getByRole("status", { name: "Preview status" }).textContent).toBe("Reloaded");

    const picker = screen.getByRole("button", { name: "Preview source" });
    expect(picker.getAttribute("aria-haspopup")).toBe("menu");
    await user.click(picker);

    const radios = screen.getAllByRole("menuitemradio", { hidden: true });
    expect(radios).toHaveLength(2);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(picker));

    await user.click(picker);
    const monthItem = screen.getAllByRole("menuitemradio", { hidden: true })[1];
    expect(monthItem).toBeDefined();
    if (!monthItem) return;
    await user.click(monthItem);
    await waitFor(() => {
      expect(screen.getByLabelText("Preview address").textContent).toBe("/runner/examples/month");
    });
    expect(screen.getByTitle("Preview: Example, /runner/examples/month")).toBeTruthy();
  });

  it("announces Unavailable when a source cannot be framed", () => {
    const remote: PreviewSource = { tier: "remote", url: "remote://preview" };
    render(<AppPreview source={remote} appearance="light" />);
    expect(screen.getByText("Remote")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Preview status" }).textContent).toBe("Unavailable");
    expect(screen.getByText("Preview unavailable")).toBeTruthy();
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

  it("clears the hosted preview surface when the framed source changes", async () => {
    const surface = {
      type: "A2UI_SURFACE",
      surfaceId: "preview-host",
      rootId: "root",
      nodes: [{ id: "root", component: "Text", props: { text: "Hello preview", variant: "body" } }],
    };
    const { rerender } = render(
      <AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="light" />,
    );
    const frame = screen.getByTitle("Example app preview") as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent("message", { data: surface, origin: "null", source: frame.contentWindow }));
    expect(await screen.findByText("Hello preview")).toBeTruthy();
    rerender(<AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="dark" />);
    await waitFor(() => expect(screen.queryByText("Hello preview")).toBeNull());
    expect(screen.getByTitle("Example app preview").getAttribute("src")).toBe("/runner/examples/kiln?theme=dark");
  });

  it("splits preview addresses for middle-truncation while preserving the exact full text", () => {
    expect(splitMiddleAddress("/runner/examples/kiln")).toEqual({ head: "/runner/examples", tail: "/kiln" });
    expect(splitMiddleAddress("/runner/examples/kiln#shop")).toEqual({ head: "/runner/examples", tail: "/kiln#shop" });
    expect(splitMiddleAddress("https://example.com")).toEqual({ head: "", tail: "https://example.com" });
    expect(splitMiddleAddress("/kiln")).toEqual({ head: "", tail: "/kiln" });
    expect(splitMiddleAddress("plain")).toEqual({ head: "", tail: "plain" });
    // Exact boundary on tail length (<= 18 splits, > 18 keeps whole).
    const tail18 = `/${"a".repeat(17)}`;
    const tail19 = `/${"a".repeat(18)}`;
    expect(splitMiddleAddress(`/runner${tail18}`)).toEqual({ head: "/runner", tail: tail18 });
    expect(splitMiddleAddress(`/runner${tail19}`)).toEqual({ head: "", tail: `/runner${tail19}` });

    fc.assert(
      fc.property(fc.string(), (value) => {
        const { head, tail } = splitMiddleAddress(value);
        return head + tail === value;
      }),
    );

    render(<AppPreview src="/runner/examples/kiln" title="Example app preview" appearance="dark" />);
    const address = screen.getByLabelText("Preview address");
    expect(address.textContent).toBe("/runner/examples/kiln");
    expect(address.querySelector("[data-slot='preview-address-tail']")?.textContent).toBe("/kiln");
  });
});
