# Voice & Layer Routing

Docked voice capture and the three routing layers that send a prompt to a rule, a decision model, or a local ACP agent.

Capture privacy for `VoiceDock` is also recorded in [ARCHITECTURE.md](ARCHITECTURE.md). Runner role routing, harnesses, and AG-UI are in [RUNNER.md](RUNNER.md).

## Docked VoiceDock

`VoiceDock` (`apps/web/src/features/voice/`) sits on the board composer with 4 selectable local voice engines:

- `Browser` Web Speech
- `Local SI` Web Worker with Moonshine STT + Kokoro-82M TTS
- `Server` OpenAI-compatible audio endpoint
- `Runner` in-process Node endpoints `/runner/voice/*`

Mute, close, engine switch, consent, and Zen mode tear down every live `MediaStreamTrack` and `SpeechRecognition` session, including captures that finish after `getUserMedia` or engine warmup.

## App-wide 3-layer routing

Route voice or prompts directly to:

- **Deterministic** (`Rule`)
- **Decision Model** (`Decide` via `/runner/decide` with A2UI `SurfaceView` rendering)
- **Local ACP LLM** (`LLM`)

The same routing is exposed read-only via WebMCP (`board_route_decision`) and MCP (`route_decision`).
