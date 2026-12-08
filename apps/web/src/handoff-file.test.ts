import { afterEach, describe, expect, it, vi } from "vitest";
import { copyHandoff, downloadHandoff, downloadSkeleton, handoffFileName, skeletonFileName } from "./handoff-file.js";

describe("handoff file", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("copies and downloads without a network call", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", () => {
      calls.push("fetch");
      return Promise.resolve();
    });
    vi.stubGlobal(
      "XMLHttpRequest",
      class {
        open() {
          calls.push("xhr");
        }
        send() {
          calls.push("xhr");
        }
      },
    );
    vi.stubGlobal(
      "WebSocket",
      class {
        constructor() {
          calls.push("ws");
        }
      },
    );
    const beacon = vi.fn(() => {
      calls.push("beacon");
      return true;
    });
    const previousBeacon = Object.getOwnPropertyDescriptor(navigator, "sendBeacon");
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
    const json = '{"model":"unset"}';
    const copied: string[] = [];
    await copyHandoff(json, async (value) => {
      copied.push(value);
    });
    const downloads: { href: string; download: string }[] = [];
    URL.createObjectURL = (blob: Blob) => {
      expect(blob.type).toBe("application/json");
      return "blob:local/handoff";
    };
    URL.revokeObjectURL = () => undefined;
    const clickAnchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(
      this: HTMLAnchorElement,
    ) {
      downloads.push({ href: this.getAttribute("href") ?? this.href, download: this.download });
    });
    downloadHandoff(json);
    expect(copied).toEqual([json]);
    expect(downloads).toEqual([{ href: "blob:local/handoff", download: handoffFileName }]);
    expect(calls).toEqual([]);
    expect(beacon).not.toHaveBeenCalled();
    clickAnchor.mockRestore();
    if (previousBeacon) Object.defineProperty(navigator, "sendBeacon", previousBeacon);
  });

  it("downloads the skeleton as its own html file", () => {
    const downloads: { href: string; download: string }[] = [];
    URL.createObjectURL = (blob: Blob) => {
      expect(blob.type).toBe("text/html");
      return "blob:local/skeleton";
    };
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) {
      downloads.push({ href: this.getAttribute("href") ?? this.href, download: this.download });
    });
    downloadSkeleton("<!doctype html>");
    expect(downloads).toEqual([{ href: "blob:local/skeleton", download: skeletonFileName }]);
  });
});
