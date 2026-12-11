# Visualizer

Canvas-first architecture & spec handoff tool: turn a free-form prompt and three focused questions into reactive Excalidraw sheets and a deterministic handoff JSON without network or LLM calls at export.

## Flow & Local Agent Surfaces

```mermaid
flowchart LR
  Start[Start Board & Docked Input] --> Pick[Pick App Type]
  Pick --> Canvas[Reactive Excalidraw Canvas]
  Pick --> Sidebar[Folding Question Sidebar]
  Sidebar -->|Review & Handoff| Review[Review Panel]
  Review -->|Copy / Download / Send ACP| Done[Done & Open Gaps]
  Done -->|Reset to Edit| Canvas
  WebMCP[In-browser WebMCP & UI-SDK] --> Canvas
  CLI[CLI -p & stdio MCP] --> Handoff[Deterministic Handoff JSON]
```

## Quick Commands

```bash
npm run dev
npm test
npm run docs:mermaid
npx visualizer -p "a bakery order web app" --answer who=users,hold=db,reach=both --decide gap:auth=magic,gap:deploy=vercel
```
