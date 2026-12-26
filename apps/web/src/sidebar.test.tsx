import { fireEvent, render, screen } from "@testing-library/react";
import * as S from "@p10ns11y/sdk";
import { vi } from "vite-plus/test";
import { HandoffSummary, QuestionsSidebar } from "./features/board/QuestionsSidebar";

const handoff: S.Handoff = {
  model: "unset",
  answers: { what: "webApp", who: "team", hold: "records" },
  open: ["auth"],
  design: { settled: [] },
  template: "webApp",
  tools: [],
  sheets: [
    {
      id: "app",
      kind: "app",
      title: "App",
      items: [{ id: "f1", sheet: "app", kind: "frame", x: 0, y: 0, text: "Sign in" }],
    },
  ],
  screens: [{ id: "f1", sheet: "app", title: "Sign in", contents: [] }],
};

describe("handoff summary", () => {
  it("reads in plain words, with no JSON keys on show", () => {
    render(<HandoffSummary handoff={handoff} />);
    expect(screen.getByText("Web app")).toBeTruthy();
    expect(screen.getByText("Who is it for?")).toBeTruthy();
    expect(screen.getByText("A team")).toBeTruthy();
    expect(screen.getByText("Records")).toBeTruthy();
    expect(screen.getByText(/App: 1 item/)).toBeTruthy();
    expect(screen.getByText(/1 screen: Sign in/)).toBeTruthy();
    expect(screen.getByText("Still open: Do people need an account?")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/"settled"|"model"|unset/);
  });

  it("wraps and scrolls View JSON without horizontal clipping in handedOff state", () => {
    const longUrl = "https://example.com/" + "segment/".repeat(20);
    const snap: S.Snapshot = {
      ...S.emptySnapshot(),
      text: longUrl,
      type: "webApp",
      flow: "handedOff",
      answers: {
        who: { choice: "users", by: "human" },
        hold: { choice: "records", by: "human" },
        reach: { choice: "page", by: "human" },
      },
      decisions: [{ card: "auth", choice: "email", by: "human", seq: 1 }],
    };

    render(
      <QuestionsSidebar state={snap} commit={() => {}} onClear={() => {}} onCopy={() => {}} onDownload={() => {}} />,
    );

    const trigger = screen.getByRole("button", { name: "View JSON" });
    expect(trigger).toBeTruthy();
    fireEvent.click(trigger);
    const pre = trigger.closest("section")?.querySelector("pre");
    expect(pre).not.toBeNull();
    expect(pre?.className).toContain("whitespace-pre-wrap");
    expect(pre?.className).toContain("break-words");
    expect(pre?.className).toContain("overflow-auto");
    expect(pre?.closest("section")?.className).toContain("min-w-0");
  });

  it("offers Download Mermaid when the reviewing handoff includes a system spec", () => {
    const snap: S.Snapshot = {
      ...S.emptySnapshot(),
      type: "website",
      flow: "reviewing",
      diagramSpecs: {
        system: {
          version: 1,
          id: "system-board",
          title: "Static pages",
          type: "architecture",
          nodes: [{ id: "web", label: "Web", role: "frontend" }],
          edges: [],
        },
      },
    };
    const onDownload = vi.fn();
    render(
      <QuestionsSidebar
        state={snap}
        commit={() => {}}
        onClear={() => {}}
        onCopy={() => {}}
        onDownload={onDownload}
        handoffExtras={{ system: snap.diagramSpecs?.system }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Download Mermaid" }));
    expect(onDownload).toHaveBeenCalledWith("system.mmd", expect.stringContaining("flowchart LR"));
  });
});
