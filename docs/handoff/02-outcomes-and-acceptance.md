# 2. Outcomes and acceptance

## Outcomes

| Id | Outcome |
| :--- | :--- |
| O1 | A person goes from an empty board to a handoff with no open gaps without reading instructions. |
| O2 | The same inputs always give the same handoff bytes. |
| O3 | Agents reach every human action: in the browser through WebMCP, outside it through the SDK or MCP, and with their own harness through ACP. |
| O4 | It runs on the person's machine with one command, no account and no API key. |
| O5 | It looks and moves like the shipped design system, in light and dark, at WCAG AA. |
| O6 | A small, high-quality test set guards only the critical paths, and liturgy catches real design flaws in CI. |
| O7 | Each build reports findings on the shared UI foundation (shadcn + ui-sdk, A2UI and AG-UI, adaptate) back to the shared library. |

## Acceptance criteria

Each line is one check. A build is done when every check passes on CI.

| Id | Outcome | Check | How it is verified |
| :--- | :--- | :--- | :--- |
| AC-01 | O1 | First paint shows only the board, six starter cards, the docked input and one Settings button. No board chrome (stage line, log, controls), stepper or sidebar content is in the DOM. | DOM test at 1280 and 390 wide |
| AC-02 | O1 | Typing, pasting, dictating and attaching all end in the one input; free text never picks an app type. | Unit test per input path |
| AC-03 | O1 | Picking a type reveals the next question only; progress reads as a count ("2 of 4 answered"), never a percent. | DOM test |
| AC-04 | O1 | Every open gap shows as a card; Done lists open gaps by name and still allows Copy and Download. | DOM test plus handoff test |
| AC-05 | O2 | Two independent builds of each fixture give the same SHA-256; volatile fields (`by`, `seq`, `when`) stay out of the hash. | `pnpm test:handoff` |
| AC-06 | O2 | Export performs zero `fetch` calls and zero model calls. | Unit test with a throwing `fetch` stub |
| AC-07 | O3 | An agent goes from empty board to Done using only WebMCP tools, and its picks stay `by: agent` until a person confirms. | Browser test against `navigator.modelContext` |
| AC-08 | O3 | An MCP client and the UI produce byte-identical handoffs for the same steps. | Contract test: MCP stdio client against the SDK |
| AC-09 | O3 | `visualizer -p "<prompt>"` prints one handoff JSON to stdout and exits 0; with open gaps it exits 2 and prints them. | CLI test |
| AC-10 | O4 | `npx <package> start` serves the app and the SDK on `127.0.0.1` with no environment variable set; `start mcp` speaks MCP over stdio. | CLI smoke test in CI |
| AC-11 | O3 | ACP sessions start only from the local process (never the hosted tier) and only after the person picks a harness; the harness itself may be local or remote. | Unit test on the ACP launcher |
| AC-12 | O5 | Ink and muted text on every surface and gem light wash meet 4.5:1; control edges meet 3:1; in both themes. | Contrast unit test over `tokens.ts` |
| AC-13 | O5 | Teal fills one control per screen; gem mid is never text or a control fill; citrine is never behind type; selected is never colour alone. | Token lint plus DOM test |
| AC-14 | O5 | With reduced motion, no transform or layout animation runs and no duration exceeds 80 ms. | Playwright motion test |
| AC-15 | O5 | No axe A or AA violation on each screen, light and dark, wide and narrow. Every pointer action has a keyboard path; targets are 44 px or more at 720 px and below. | Playwright axe and keyboard tests |
| AC-16 | O1 | Reload restores the session; a corrupt or unknown stored payload is discarded and the board starts empty. | Unit test plus one browser test |
| AC-17 | O6 | The e2e set covers only the critical paths in [7. Build prompts](07-build-prompts.md), each anchored on a `data-lcv` mark. | Review of the e2e list |
| AC-18 | All | Every Mermaid fence in `README.md` and `docs/**` parses. | `pnpm docs:mermaid` |
| AC-19 | O6 | Liturgy reads every machine and the failing-spec queue against the hand-written oracle and fails on real design flaws across CI runs. Proof: with a seeded known flaw (the #39 reset bug) liturgy is red; with the fix it is green. Each expected-to-fail spec turns green in its own PR. | CI run on the seeded-flaw branch plus `pnpm liturgy` |
| AC-20 | O3, O7 | An AG-UI event carrying an A2UI surface is validated by adaptate, rendered from `catalog.json`, and every action goes through SDK operations; invalid or unknown components are rejected. | Contract test: AG-UI event fixtures (valid, unknown component, invalid props) against the SDK |
| AC-21 | O1, O5 | Limited mobile (D28): at 390 px wide, the user can answer the questions, review the canvas and the handoff, approve, and make small tweaks, including the Annotate-style tweak loop after the first build. Building on the full canvas, multi-select and fine edits are desktop-only in v1. | Playwright at 390 px: walk through answer, review, approve and one tweak |
| AC-22 | O5 | Desktop layout (D29): above 720 px, the default split is canvas about 62% and sidebar about 38%, with the sidebar open. The sidebar is never narrower than about 320 px and has a maximum width on wide screens; both panes can be resized by pointer and keyboard. | Playwright layout test at 1280 and 1920 wide |

Next: [3. Feature specs](03-feature-specs.md).
