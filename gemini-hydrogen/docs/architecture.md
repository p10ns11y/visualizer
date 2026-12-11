# Architecture & State Machine

## Flow Machine (AC-19 Oracle Contract)

```mermaid
stateDiagram-v2
  [*] --> composing
  composing --> reviewing : REVIEW
  reviewing --> composing : EDIT
  reviewing --> handedOff : HANDOFF
  handedOff --> composing : EDIT
  handedOff --> composing : RESET
```

## Reactive Sheet Sync & Deterministic Export

```mermaid
flowchart TD
  Prompt[Prompt Text & Signals] --> Extraction[Zero-LLM Signal Extraction]
  Extraction --> AppSheet[Reactive App Sheet & Insight Note]
  Extraction --> SysSheet[Reactive System Sheet]
  Answers[Question Answers & Custom Words] --> AppSheet
  Answers --> SysSheet
  AppSheet --> Handoff[Canonical SHA-256 Handoff JSON]
  SysSheet --> Handoff
```
