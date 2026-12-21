import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorFallbackCard, MetricReadout, MonoLabel, StatusPill, SurfaceCard } from "@/ui";

describe("core surface & observatory primitives", () => {
  it("renders MonoLabel, StatusPill, SurfaceCard, and MetricReadout with semantic slots", () => {
    render(
      <SurfaceCard
        eyebrow="Live Energy Flow"
        title="Solara Microgrid"
        description="Local droop active"
        badge={
          <StatusPill gem="emerald" dot>
            CB: CLOSED
          </StatusPill>
        }
      >
        <MetricReadout label="Solar Array" value="124.7" unit="kW" caption="Nominal irradiance" gem="topaz" />
        <MonoLabel as="p">Append-only JSONL</MonoLabel>
      </SurfaceCard>,
    );

    expect(screen.getByRole("heading", { name: "Solara Microgrid" })).toBeTruthy();
    expect(screen.getByText("Live Energy Flow")).toBeTruthy();
    expect(screen.getByText("CB: CLOSED")).toBeTruthy();
    expect(screen.getByText("124.7")).toBeTruthy();
    expect(screen.getByText("kW")).toBeTruthy();
    expect(screen.getByText("Append-only JSONL")).toBeTruthy();
    expect(document.querySelector('[data-slot="surface-card"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="status-pill"]')?.getAttribute("data-gem")).toBe("emerald");
    expect(document.querySelector('[data-slot="metric-readout"]')?.getAttribute("data-gem")).toBe("topaz");
  });

  it("renders ErrorFallbackCard with a working recovery action", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    render(
      <ErrorFallbackCard
        title="Board failed to render"
        description="Your session is still saved locally."
        actionLabel="Reload board"
        onAction={onAction}
      />,
    );

    expect(screen.getByText("Board failed to render")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reload board" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
