import { SOURCE_GROUPS } from "@p10ns11y/sdk";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ProjectsSidebar, hasOverflowBelow } from "./ProjectsSidebar";

afterEach(() => {
  cleanup();
});

describe("ProjectsSidebar Sources section (IC-12, IC-13, IC-17)", () => {
  it("lists all four source groups in a ul, disabled by default, with locality and text status words, without network calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(
      <ProjectsSidebar
        projects={[]}
        gem={() => "pearl"}
        collapsed={false}
        onOpen={vi.fn()}
        onNew={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const sources = screen.getByRole("region", { name: "Sources" });
    const groupList = within(sources).getByRole("list", { name: "Source groups" });
    expect(groupList.tagName).toBe("UL");

    for (const group of SOURCE_GROUPS) {
      const list = within(sources).getByRole("list", { name: group });
      expect(list.tagName).toBe("UL");
      expect(within(list).getAllByRole("listitem").length).toBeGreaterThan(0);
    }

    const rows = sources.querySelectorAll<HTMLLIElement>("[data-source-id]");
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      expect(row.dataset.sourceEnabled).toBe("false");
      const status = row.querySelector("[data-slot='source-status']");
      expect(status?.textContent?.trim()).toBe("Disabled");
    }

    expect(within(sources).getAllByText("On this machine").length).toBeGreaterThan(0);
    expect(within(sources).getAllByText("Cloud").length).toBeGreaterThan(0);
    expect(within(sources).getByText("Worked example preview")).toBeTruthy();
    expect(within(sources).getByText("Remote sandbox preview")).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("exposes a keyboard-focusable scrollable region with visible focus ring for IC-17", async () => {
    const user = userEvent.setup();
    render(
      <ProjectsSidebar
        projects={[]}
        gem={() => "pearl"}
        collapsed={false}
        onOpen={vi.fn()}
        onNew={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const scrollRegion = screen.getByRole("region", { name: "Workspace drawer" });
    expect(scrollRegion.getAttribute("data-slot")).toBe("workspace-scroll");
    expect(scrollRegion.getAttribute("tabindex")).toBe("0");
    expect(scrollRegion.className).toContain("overflow-y-auto");
    expect(scrollRegion.className).toContain("focus-visible:ring-2");

    // Tab through New app, Esc close, and onto the scrollable region.
    await user.tab();
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(scrollRegion);
  });

  it("computes overflow below strictly from scroll metrics", () => {
    expect(hasOverflowBelow({ scrollHeight: 400, scrollTop: 0, clientHeight: 400 })).toBe(false);
    expect(hasOverflowBelow({ scrollHeight: 401, scrollTop: 0, clientHeight: 400 })).toBe(false);
    expect(hasOverflowBelow({ scrollHeight: 402, scrollTop: 0, clientHeight: 400 })).toBe(true);
    expect(hasOverflowBelow({ scrollHeight: 500, scrollTop: 99, clientHeight: 400 })).toBe(false);
    expect(hasOverflowBelow({ scrollHeight: 500, scrollTop: 98, clientHeight: 400 })).toBe(true);
    expect(hasOverflowBelow({ scrollHeight: 500, scrollTop: 0, clientHeight: 0 })).toBe(false);
  });

  it("shows a visible More below cue when the scroll container overflows", () => {
    const { container } = render(
      <ProjectsSidebar
        projects={[]}
        gem={() => "pearl"}
        collapsed={false}
        onOpen={vi.fn()}
        onNew={vi.fn()}
        onRemove={vi.fn()}
      />,
    );

    const scrollRegion = container.querySelector<HTMLElement>("[data-slot='workspace-scroll']");
    expect(scrollRegion).not.toBeNull();
    if (!scrollRegion) return;

    // jsdom defaults to 0 clientHeight -> no overflow cue shown.
    expect(container.querySelector("[data-slot='workspace-more-cue']")).toBeNull();

    Object.defineProperty(scrollRegion, "clientHeight", { configurable: true, value: 240 });
    Object.defineProperty(scrollRegion, "scrollHeight", { configurable: true, value: 420 });
    Object.defineProperty(scrollRegion, "scrollTop", { configurable: true, value: 0, writable: true });
    fireEvent.scroll(scrollRegion);

    expect(screen.getByText("More below")).toBeTruthy();

    scrollRegion.scrollTop = 180;
    fireEvent.scroll(scrollRegion);
    expect(container.querySelector("[data-slot='workspace-more-cue']")).toBeNull();
  });
});
