import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { FilterBar, SectionHeader, Stack, ToolbarRow, ViewShell } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { deviceRole } from "./roles";
import "./index.css";

function applyFixtureTheme() {
  const stored = localStorage.getItem("visualizer:theme");
  const theme = stored === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  document.documentElement.classList.toggle("dark", theme === "dark");
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const anyFine = window.matchMedia("(any-pointer: fine)").matches;
  document.documentElement.dataset.role = deviceRole({ coarse, anyFine, width: window.innerWidth });
}

applyFixtureTheme();

function LayoutFixture() {
  return (
    <ViewShell
      header={
        <ToolbarRow
          start={<h1 className="truncate font-heading text-xl tracking-tight">Studio</h1>}
          end={
            <Button variant="ghost" className="min-h-11 min-w-11 px-3">
              History
            </Button>
          }
        />
      }
      toolbar={
        <ToolbarRow
          start={<span className="truncate text-sm text-muted-foreground">December</span>}
          nav={
            <>
              <Button variant="outline" className="min-h-11 min-w-11 px-0" aria-label="Previous">
                <ChevronLeftIcon aria-hidden="true" />
              </Button>
              <Button variant="outline" className="min-h-11 min-w-11 px-0" aria-label="Next">
                <ChevronRightIcon aria-hidden="true" />
              </Button>
            </>
          }
          end={<Button className="min-h-11 px-3">Today</Button>}
        />
      }
      filters={
        <FilterBar activeCount={0}>
          <Button variant="outline" className="min-h-11" aria-pressed="false">
            All
          </Button>
          <Button variant="outline" className="min-h-11" aria-pressed="false">
            Pinned
          </Button>
        </FilterBar>
      }
    >
      <Stack gap={3}>
        <SectionHeader title="This month" meta="0 items" />
        <p className="text-sm text-muted-foreground">No history yet. Sessions are saved from now on.</p>
      </Stack>
    </ViewShell>
  );
}

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <LayoutFixture />
    </StrictMode>,
  );
}
