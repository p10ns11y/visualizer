import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
import { VoiceDock } from "./VoiceDock";

describe("VoiceDock", () => {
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
});
