import { SOURCE_GROUPS } from "@p10ns11y/sdk";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ProjectsSidebar } from "./ProjectsSidebar";

afterEach(() => {
  cleanup();
});

describe("ProjectsSidebar Sources section (IC-12, IC-13)", () => {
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
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
