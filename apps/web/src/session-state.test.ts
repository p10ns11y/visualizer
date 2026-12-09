import { describe, expect, it } from "vitest";
import app from "./App.tsx?raw";

describe("session state lives in the machine", () => {
  it("keeps answers, decisions, design, tools, model id and template out of React state", () => {
    expect(app).not.toMatch(/useReducer/);
    expect(app).not.toMatch(/const \[(flow|answers|decisions|design|tools|modelId|template)\b/);
    expect(app).not.toMatch(/\bset(Flow|Answers|Decisions|Design|Tools|ModelId|Template)\b/);
    const typed = app.split("\n").filter((line) => /useState<(FlowState|Answers|Decisions|Design|ToolChoices|TemplateChoice|Context)>/.test(line));
    expect(typed.map((line) => line.trim())).toEqual(["const [picked, setPicked] = useState<Answers>({});"]);
    expect(app).not.toMatch(/\b(flow|answers|decisions|design|tools|model|template)Ref\b/);
    expect(app.match(/useState<SessionState>/g)).toHaveLength(1);
  });

  it("changes the session only through apply(event)", () => {
    expect(app.match(/sessionRef\.current = /g)).toHaveLength(2);
    expect(app).toMatch(/sessionRef\.current = next;/);
    expect(app.match(/applySession\(/g)).toHaveLength(1);
    expect(app.match(/setView\(/g)).toHaveLength(1);
    expect(app).toMatch(/setView\(live\(\)\)/);
    expect(app).toMatch(/commit\(publish, \[\], undefined/);
    expect(app.match(/\bpublish\(\)/g)).toHaveLength(7);
  });
});
