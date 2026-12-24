import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Field, FieldLabel, Input, createAgent, createHistory, definePrimitive } from "@/ui";
import { definePrimitive as coreDefinePrimitive } from "@ui-sdk/core";

afterEach(() => {
  cleanup();
});

describe("ui-sdk history and primitive exports", () => {
  it("re-exports the real definePrimitive from the pinned core package", () => {
    expect(typeof definePrimitive).toBe("function");
    expect(definePrimitive).toBe(coreDefinePrimitive);
  });

  it("undoes only agent edits and leaves later human edits in place", async () => {
    const user = userEvent.setup();
    const agent = createAgent();
    const history = createHistory(agent);
    render(
      <div>
        <Field>
          <FieldLabel>Project name</FieldLabel>
          <Input aria-label="Project name" defaultValue="start" />
        </Field>
        <Field>
          <FieldLabel>Owner note</FieldLabel>
          <Input aria-label="Owner note" defaultValue="human" />
        </Field>
      </div>,
    );

    const acted = await agent.act({
      steps: [{ ref: "Project name", action: "setValue", args: ["from-agent"] }],
    });
    expect(acted.ok, acted.error?.message).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>("Project name").value).toBe("from-agent");

    await user.clear(screen.getByLabelText("Owner note"));
    await user.type(screen.getByLabelText("Owner note"), "kept-human");
    expect(screen.getByLabelText<HTMLInputElement>("Owner note").value).toBe("kept-human");

    await history.undoSource("agent");
    expect(screen.getByLabelText<HTMLInputElement>("Project name").value).toBe("start");
    expect(screen.getByLabelText<HTMLInputElement>("Owner note").value).toBe("kept-human");
    history.destroy();
  });

  it("never discards generated human edits when undoing the agent", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.stringMatching(/^[A-Za-z]{1,8}$/),
        fc.stringMatching(/^[A-Za-z]{1,8}$/),
        async (agentValue, humanValue) => {
          const user = userEvent.setup();
          const agent = createAgent();
          const history = createHistory(agent);
          const view = render(
            <div>
              <Field>
                <FieldLabel>Agent field</FieldLabel>
                <Input aria-label="Agent field" defaultValue="a0" />
              </Field>
              <Field>
                <FieldLabel>Human field</FieldLabel>
                <Input aria-label="Human field" defaultValue="h0" />
              </Field>
            </div>,
          );
          try {
            const acted = await agent.act({
              steps: [{ ref: "Agent field", action: "setValue", args: [agentValue] }],
            });
            if (!acted.ok) return false;
            await user.clear(screen.getByLabelText("Human field"));
            await user.type(screen.getByLabelText("Human field"), humanValue);
            await history.undoSource("agent");
            return (
              screen.getByLabelText<HTMLInputElement>("Agent field").value === "a0" &&
              screen.getByLabelText<HTMLInputElement>("Human field").value === humanValue
            );
          } finally {
            history.destroy();
            view.unmount();
          }
        },
      ),
      { numRuns: 8 },
    );
  });
});
