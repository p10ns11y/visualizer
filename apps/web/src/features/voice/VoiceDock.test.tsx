import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { VoiceDock } from "./VoiceDock";

describe("VoiceDock", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders collapsed controls and expands the live transcript tray on chevron click", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn();

    render(<VoiceDock open onClose={onClose} onSubmit={onSubmit} />);

    expect(screen.getByRole("region", { name: "Voice assistant" })).toBeTruthy();
    const expand = screen.getByRole("button", { name: "Expand voice transcript" });
    await user.click(expand);

    expect(screen.getByRole("button", { name: "Collapse voice transcript" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Close voice session" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows a visible one-line privacy notice when browser speech recognition is active", async () => {
    vi.stubGlobal(
      "SpeechRecognition",
      class {
        continuous = false;
        interimResults = false;
        lang = "";
        onresult = null;
        onerror = null;
        start() {}
        stop() {}
      },
    );
    const user = userEvent.setup();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    expect(screen.getByText(/browser speech recognition may send audio to your browser vendor/i)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Voice speed, engine, and routing layer" }));
    const engineGroup = await screen.findByRole("radiogroup", { name: "Voice engine", hidden: true });
    await user.click(within(engineGroup).getByRole("radio", { name: "Server", hidden: true }));

    expect(screen.queryByText(/browser speech recognition may send audio to your browser vendor/i)).toBeNull();

    await user.click(within(engineGroup).getByRole("radio", { name: "Browser", hidden: true }));
    expect(screen.getByText(/browser speech recognition may send audio to your browser vendor/i)).toBeTruthy();
  });

  it("handles missing SpeechRecognition support gracefully and disables the Browser option", async () => {
    const user = userEvent.setup();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    expect(screen.getByText(/Browser SpeechRecognition is unavailable here/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use Local SI" })).toBeTruthy();
    const mic = screen.getByRole("button", { name: "Mute microphone" });
    expect((mic as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "Voice speed, engine, and routing layer" }));
    const engineGroup = await screen.findByRole("radiogroup", { name: "Voice engine", hidden: true });
    const browserOption = within(engineGroup).getByRole("radio", { name: "Browser", hidden: true });
    expect(browserOption.getAttribute("aria-disabled") === "true" || browserOption.hasAttribute("data-disabled")).toBe(
      true,
    );
  });
});
