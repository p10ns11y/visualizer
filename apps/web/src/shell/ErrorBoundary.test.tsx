import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { ErrorBoundary } from "./ErrorBoundary";

describe("ErrorBoundary", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders fallback UI when a child throws and recovers on Reset view", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const user = userEvent.setup();
    const onReload = vi.fn();
    let shouldThrow = true;

    function Boom() {
      if (shouldThrow) throw new Error("Simulated render crash");
      return <p>Recovered workspace</p>;
    }

    render(
      <ErrorBoundary
        onReset={() => {
          shouldThrow = false;
        }}
        onReload={onReload}
      >
        <Boom />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("Simulated render crash")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(onReload).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Reset view" }));
    expect(screen.getByText("Recovered workspace")).toBeTruthy();
  });
});
