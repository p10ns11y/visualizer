import { folderSourceOf, type FolderInspection } from "@p10ns11y/sdk";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { DesignChoice, FigmaLinked } from "./DesignChoice";
import { pickFolder } from "@/lib/folderClient";
import { OpenFolderButton } from "./OpenFolder";

const inspection: FolderInspection = {
  v: 1,
  name: "shop",
  kind: "codebase",
  elyxFiles: [],
  preview: { script: "dev", command: "pnpm run dev" },
  dependencies: ["@mui/material", "react"],
  topDirs: ["src"],
  visualizer: null,
};

function reply(status: number, body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("OpenFolderButton", () => {
  it("opens through the native dialog route and hands the inspection over", async () => {
    const fetchMock = vi.fn(() => reply(200, { inspection }));
    vi.stubGlobal("fetch", fetchMock);
    const onOpened = vi.fn();
    render(<OpenFolderButton onOpened={onOpened} />);
    fireEvent.click(screen.getByRole("button", { name: "Open folder" }));
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith(inspection));
    expect(fetchMock).toHaveBeenCalledWith("/runner/folder/pick", expect.objectContaining({ method: "POST" }));
  });

  it("falls back to a typed folder path when no dialog exists, and shows a failed open", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() =>
        reply(501, { error: "No folder dialog on this machine. Type the folder path.", fallback: "manual" }),
      )
      .mockImplementationOnce(() => reply(404, { error: "That folder was not found." }))
      .mockImplementationOnce(() => reply(200, { inspection }));
    vi.stubGlobal("fetch", fetchMock);
    const onOpened = vi.fn();
    render(<OpenFolderButton onOpened={onOpened} />);
    fireEvent.click(screen.getByRole("button", { name: "Open folder" }));
    const field = await screen.findByLabelText("Folder path");
    expect(screen.getByText(/Type the folder path/)).toBeTruthy();
    fireEvent.change(field, { target: { value: "/work/missing" } });
    fireEvent.click(screen.getByRole("button", { name: "Open", hidden: true }));
    expect(await screen.findByText("That folder was not found.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Folder path"), { target: { value: "/work/shop" } });
    fireEvent.click(screen.getByRole("button", { name: "Open", hidden: true }));
    await waitFor(() => expect(onOpened).toHaveBeenCalledWith(inspection));
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toEqual({ path: "/work/shop" });
  });
});

describe("folderClient", () => {
  it("maps the runner's no-dialog reply to the manual fallback and an unreadable body to a failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(501, { error: "No folder dialog." })),
    );
    expect(await pickFolder()).toEqual({ kind: "manual", error: "No folder dialog." });
    vi.stubGlobal(
      "fetch",
      vi.fn(() => reply(200, { inspection: { v: 1, name: "/abs/path" } })),
    );
    expect((await pickFolder()).kind).toBe("failed");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("offline"))),
    );
    expect(await pickFolder()).toMatchObject({ kind: "failed", error: expect.stringMatching(/No local runner/) });
  });
});

describe("DesignChoice", () => {
  const folder = folderSourceOf(inspection);

  it("lists libraries with the detected one marked, adds more, and records each choice", () => {
    const onChoose = vi.fn();
    render(<DesignChoice folder={folder} onChoose={onChoose} onRescan={vi.fn()} rescanning={false} />);
    expect(screen.getByRole("heading", { name: /How should Design show shop/ })).toBeTruthy();
    const mui = screen.getByRole("button", { name: /Material UI/ });
    expect(mui.textContent).toContain("in package.json");
    fireEvent.click(mui);
    expect(onChoose).toHaveBeenLastCalledWith({ design: "library", library: "Material UI" });
    fireEvent.change(screen.getByLabelText("Add a library"), { target: { value: "Park UI" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onChoose).toHaveBeenLastCalledWith({ libraries: ["Material UI", "Park UI"] });
    fireEvent.click(screen.getByRole("button", { name: "None, continue" }));
    expect(onChoose).toHaveBeenLastCalledWith({ design: "none" });
  });

  it("imports only a real Figma link and rescans for .elyx", () => {
    const onChoose = vi.fn();
    const onRescan = vi.fn();
    render(<DesignChoice folder={folder} onChoose={onChoose} onRescan={onRescan} rescanning={false} />);
    fireEvent.change(screen.getByLabelText("Figma file link"), { target: { value: "https://example.com/x" } });
    fireEvent.click(screen.getByRole("button", { name: "Import Figma link" }));
    expect(screen.getByText("Paste a figma.com file or design link.")).toBeTruthy();
    expect(onChoose).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Figma file link"), {
      target: { value: "https://www.figma.com/design/AbCdEf123/Shop" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import Figma link" }));
    expect(onChoose).toHaveBeenLastCalledWith({
      design: "figma",
      figmaUrl: "https://www.figma.com/design/AbCdEf123/Shop",
    });
    fireEvent.click(screen.getByRole("button", { name: "Rescan for .elyx" }));
    expect(onRescan).toHaveBeenCalledTimes(1);
  });

  it("shows a linked Figma file with an external link and a way back", () => {
    const onChange = vi.fn();
    const linked = { ...folder, design: "figma" as const, figmaUrl: "https://www.figma.com/design/AbCdEf123/Shop" };
    render(<FigmaLinked folder={linked} onChange={onChange} />);
    expect(screen.getByRole("link", { name: /Open in Figma/ }).getAttribute("href")).toBe(linked.figmaUrl);
    fireEvent.click(screen.getByRole("button", { name: "Change design source" }));
    expect(onChange).toHaveBeenCalled();
  });
});
