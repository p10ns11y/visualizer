import type { ArchifyLiteSpec, SheetItem } from "@p10ns11y/sdk";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ArchifyLiteCanvas } from "./ArchifyLiteCanvas";
import { deleteDiagramBlob, getDiagramBlob, hasScripts, putDiagramBlob, sanitizeHtmlCard } from "./diagramBlobStore";

const SAMPLE_SPEC: ArchifyLiteSpec = {
  version: 1,
  id: "sample-sys",
  title: "Sample System",
  type: "architecture",
  preset: "editorial",
  groups: [
    { id: "clients", label: "Clients", role: "frontend" },
    { id: "core", label: "Core", role: "backend" },
  ],
  nodes: [
    {
      id: "web",
      label: "Web Client",
      sublabel: "React",
      role: "frontend",
      group: "clients",
      summary: "Interactive browser client.",
      cite: { path: "apps/web/src/App.tsx", lines: "1-40" },
    },
    {
      id: "api",
      label: "Core API",
      sublabel: "Node / HTTP",
      role: "backend",
      group: "core",
      summary: "Handles requests and invariants.",
    },
    {
      id: "db",
      label: "Primary DB",
      sublabel: "Postgres",
      role: "database",
      summary: "Persistent relational storage.",
    },
  ],
  edges: [
    { id: "e-web-api", from: "web", to: "api", label: "HTTPS", kind: "emphasis" },
    { id: "e-api-db", from: "api", to: "db", label: "SQL", kind: "normal" },
  ],
};

describe("ArchifyLiteCanvas", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders nodes and edges and toggles Still <-> Live motion with .archify-live", async () => {
    const user = userEvent.setup();
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    expect(screen.getByRole("img", { name: "Sample System" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Web Client" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Core API" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Primary DB" })).toBeTruthy();
    expect(container.querySelectorAll("[data-edge-id]")).toHaveLength(2);

    const wrapper = container.querySelector("[data-archify-canvas='true']");
    expect(wrapper?.classList.contains("archify-live")).toBe(false);

    const toggle = screen.getByRole("button", { name: "Switch motion to Live" });
    await user.click(toggle);

    expect(wrapper?.classList.contains("archify-live")).toBe(true);
    expect(localStorage.getItem("visualizer.motion.v1")).toBe("live");
    expect(container.querySelectorAll(".archify-comet").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Switch motion to Still" }));
    expect(wrapper?.classList.contains("archify-live")).toBe(false);
    expect(localStorage.getItem("visualizer.motion.v1")).toBe("still");
  });

  it("opens Semantic Passport on node click and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    await user.click(screen.getByRole("button", { name: "Web Client" }));
    const dialog = screen.getByRole("dialog", { name: "Passport: Web Client" });
    expect(dialog).toBeTruthy();
    expect(screen.getByText("Interactive browser client.")).toBeTruthy();
    expect(screen.getByText("apps/web/src/App.tsx:1-40")).toBeTruthy();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Passport: Web Client" })).toBeNull();
  });

  it("runs Route Probe between two nodes and highlights the directed path", async () => {
    const user = userEvent.setup();
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" />);

    await user.click(screen.getByRole("button", { name: "Web Client" }));
    await user.click(screen.getByRole("button", { name: "Trace route from here" }));

    expect(screen.getByText(/click a target node/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Primary DB" }));

    const activeNodes = container.querySelectorAll("[data-node-id][data-route-active='true']");
    const activeEdges = container.querySelectorAll("[data-edge-id][data-route-active='true']");
    expect(activeNodes).toHaveLength(3);
    expect(activeEdges).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Clear route" }));
    expect(container.querySelectorAll("[data-route-active='true']")).toHaveLength(0);
  });

  it("projects the spec to editable Excalidraw SheetItems via onProjectToExcalidraw", async () => {
    const user = userEvent.setup();
    let projected: SheetItem[] = [];
    render(
      <ArchifyLiteCanvas
        spec={SAMPLE_SPEC}
        sheetId="system"
        onProjectToExcalidraw={(items) => {
          projected = items;
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Project to Excalidraw" }));
    expect(projected.length).toBeGreaterThanOrEqual(5);
    expect(projected.some((item) => item.id === "al-sample-sys-n-web" && item.sheet === "system")).toBe(true);
    expect(projected.some((item) => item.id === "al-sample-sys-e-e-web-api" && item.kind === "arrow")).toBe(true);
  });

  it("renders scripted HTML blobs strictly inside a sandboxed iframe", async () => {
    await putDiagramBlob("html-scripted", {
      mimeType: "text/html",
      content: "<div>Hi</div><script>window.alert(1)</script>",
    });
    const { container } = render(<ArchifyLiteCanvas spec={SAMPLE_SPEC} sheetId="system" htmlBlobId="html-scripted" />);

    await waitFor(() => expect(container.querySelector("[data-html-preview='true']")).toBeTruthy());
    const preview = container.querySelector("[data-html-preview='true']");
    expect(preview?.getAttribute("data-html-mode")).toBe("sandboxed-iframe");
    const iframe = screen.getByTitle("Diagram preview");
    expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
    await deleteDiagramBlob("html-scripted");
  });
});

describe("diagramBlobStore", () => {
  it("stores, retrieves, and deletes blobs without using localStorage", async () => {
    localStorage.clear();
    await putDiagramBlob("blob-1", { mimeType: "text/html", content: "<p>Hello</p>" });
    expect(localStorage.length).toBe(0);

    const fetched = await getDiagramBlob("blob-1");
    expect(fetched?.fileId).toBe("blob-1");
    expect(fetched?.mimeType).toBe("text/html");
    expect(fetched?.content).toBe("<p>Hello</p>");

    await deleteDiagramBlob("blob-1");
    expect(await getDiagramBlob("blob-1")).toBeNull();
  });

  it("detects scripts and sanitizes inline script tags and event handlers", () => {
    const dirty = '<div onclick="evil()"><a href="javascript:alert(1)">Link</a><script>alert(2)</script>Safe</div>';
    expect(hasScripts(dirty)).toBe(true);
    expect(hasScripts("<section><h1>Clean</h1></section>")).toBe(false);

    const cleaned = sanitizeHtmlCard(dirty);
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("onclick");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).toContain("Safe");
  });
});
