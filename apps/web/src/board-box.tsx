import {
  type Token,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  type TokenInputController,
  type TokenInputValue,
} from "@ui-sdk/react/token-input";
import { TriggerMenu, TriggerMenuContent, TriggerMenuEmpty, TriggerMenuItem, TriggerMenuList } from "@ui-sdk/react/trigger-menu";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle } from "@ui-sdk/react/popover";
import { SlashIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type BoardCommand = { label: string; command: string; fill?: boolean };

// A command as a pill: its value is the words the board understands, its label what a person reads.
export function commandToken(command: BoardCommand): Token {
  return { type: "command", value: command.command.trim(), label: command.label.replace(/…$/, "") };
}

// The pill and the words after it, as the one line the board's commands read.
export function boxText(value: TokenInputValue): string {
  return value
    .map((part) => (typeof part === "string" ? part : ` ${part.value} `))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

// Typing a whole command and a space turns it into a pill, as the highlight-input demo does with names.
// Only plain text at the very start counts, so a note that merely contains "review" stays a note.
export function pillFor(value: TokenInputValue, commands: BoardCommand[]): TokenInputValue | null {
  if (value.length !== 1 || typeof value[0] !== "string") return null;
  const text = value[0];
  const lower = text.toLowerCase();
  const match = [...commands]
    .sort((a, b) => b.command.trim().length - a.command.trim().length)
    .find((command) => lower.startsWith(`${command.command.trim().toLowerCase()} `));
  if (!match) return null;
  const rest = text.slice(match.command.trim().length).replace(/^\s+/, "");
  return [commandToken(match), ` ${rest}`];
}

const SHEET_LABEL: Record<string, string> = { app: "App", system: "System", connections: "Connections" };

// "…on System", "…to the Connections sheet": a plain note that names a sheet this way goes to that sheet.
// The phrase is the only thing highlighted in the box, so the highlight always means "this is where it lands".
const ROUTE = /\b(?:on|to|in)\s+(?:the\s+)?(app|system|connections)(?:\s+sheet)?\b/gi;

export type Route = { sheet: "app" | "system" | "connections"; start: number; end: number; rest: string };

export function routeOf(text: string): Route | null {
  const matches = [...text.matchAll(ROUTE)];
  const last = matches.at(-1);
  if (!last || last.index === undefined) return null;
  const sheet = (last[1] ?? "").toLowerCase() as Route["sheet"];
  const start = last.index;
  const end = start + last[0].length;
  const rest = `${text.slice(0, start)} ${text.slice(end)}`.replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
  return rest ? { sheet, start, end, rest } : null;
}

export function sheetLabel(sheet: string): string {
  return SHEET_LABEL[sheet] ?? sheet;
}

// Paint the routing phrase with the CSS Custom Highlight API, which marks text without changing the DOM
// the editor owns. Browsers without it simply show no highlight; the hint line still says where it goes.
function paintRoute(editor: HTMLElement | null, value: TokenInputValue) {
  const registry = (globalThis.CSS as unknown as { highlights?: Map<string, unknown> } | undefined)?.highlights;
  const HighlightCtor = (globalThis as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!registry || !HighlightCtor) return;
  registry.delete("board-route");
  if (!editor || value.some((part) => typeof part !== "string")) return;
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let text = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    nodes.push(node as Text);
    text += node.textContent ?? "";
  }
  const route = routeOf(text);
  if (!route) return;
  const range = document.createRange();
  let seen = 0;
  for (const node of nodes) {
    const length = node.textContent?.length ?? 0;
    if (route.start >= seen && route.start <= seen + length) range.setStart(node, route.start - seen);
    if (route.end >= seen && route.end <= seen + length) {
      range.setEnd(node, route.end - seen);
      break;
    }
    seen += length;
  }
  registry.set("board-route", new HighlightCtor(range));
}

type BoardBoxProps = {
  controller: TokenInputController;
  commands: BoardCommand[];
  placeholder: string;
  onText: (text: string) => void;
  onSend: (text: string) => void;
  onPaste?: (files: FileList) => void;
};

export function BoardBox({ controller, commands, placeholder, onText, onSend, onPaste }: BoardBoxProps) {
  const items = commands.map((command) => ({ value: command.command.trim(), label: command.label.replace(/…$/, "") }));
  const editorRef = useRef<HTMLDivElement>(null);
  // The pill whose menu is open, and the element the menu sits under.
  const [picked, setPicked] = useState<{ token: Token; anchor: HTMLElement } | null>(null);
  useEffect(() => () => paintRoute(null, []), []);

  function replacePicked(next: Token | string) {
    if (!picked) return;
    const value = controller.getValue().map((part) => (typeof part !== "string" && part.id === picked.token.id ? next : part));
    controller.setValue(value);
    setPicked(null);
    controller.focus({ at: "end" });
  }

  const pickedCommand = picked ? commands.find((command) => command.command.trim() === picked.token.value) : undefined;
  const pickedSheet = picked?.token.value.match(/^note to (\w+)/)?.[1];

  return (
    <>
    <TokenInput
      controller={controller}
      tokenDeletion="revert"
      onValueChange={(value, details) => {
        onText(boxText(value));
        requestAnimationFrame(() => paintRoute(editorRef.current, controller.getValue()));
        if (details.reason !== "input-change") return;
        const pilled = pillFor(value, commands);
        if (pilled) queueMicrotask(() => controller.setValue(pilled));
      }}
      onSubmit={(value) => {
        const text = boxText(value);
        if (!text) return;
        onSend(text);
        controller.clear();
      }}
      renderToken={(token) => (
        <TokenInputToken
          className="mx-0.5 inline-flex cursor-pointer items-center gap-1 rounded-full border border-phase/30 bg-phase/10 px-2 py-px align-baseline text-xs font-medium text-phase"
          title="Change or undo this command"
          onClick={(event) => {
            if ((event.target as Element).closest('[data-slot="token-input-token-remove"]')) return;
            setPicked({ token, anchor: event.currentTarget });
          }}
        >
          <SlashIcon aria-hidden="true" className="size-3" />
          {token.label}
          <TokenInputTokenRemove className="inline-flex cursor-pointer rounded-full opacity-70">
            <XIcon aria-hidden="true" className="size-3" />
          </TokenInputTokenRemove>
        </TokenInputToken>
      )}
    >
      <TokenInputEditor
        ref={editorRef}
        aria-label="Tell the board"
        placeholder={placeholder}
        className="max-h-40 min-h-8 flex-1 overflow-y-auto rounded-none border-0 bg-transparent shadow-none whitespace-pre-wrap break-words px-1 py-1.5 text-sm leading-5 outline-none data-empty:before:pointer-events-none data-empty:before:text-muted-foreground data-empty:before:content-[attr(aria-placeholder)]"
        onPaste={(event) => {
          if (onPaste && event.clipboardData.files.length > 0) onPaste(event.clipboardData.files);
        }}
      />
      <TriggerMenu triggers={[{ char: "/", boundary: "start", type: "command", items }]}>
        <TriggerMenuContent className="z-50 min-w-48 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
          <TriggerMenuEmpty className="px-2 py-1.5 text-muted-foreground">No command like that. Enter adds it as a note.</TriggerMenuEmpty>
          <TriggerMenuList>
            {(state) =>
              (state.items as { value: string; label: string }[]).map((item) => (
                <TriggerMenuItem
                  key={item.value}
                  value={item.value}
                  label={item.label}
                  className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <SlashIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                  {item.label}
                </TriggerMenuItem>
              ))
            }
          </TriggerMenuList>
        </TriggerMenuContent>
      </TriggerMenu>
    </TokenInput>
    <Popover open={picked !== null} onOpenChange={(open) => (open ? undefined : setPicked(null))}>
      <PopoverContent
        anchor={picked?.anchor ?? null}
        side="top"
        align="start"
        sideOffset={8}
        aria-label="Command"
        className="z-50 grid w-64 gap-2 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md"
      >
        <PopoverTitle className="font-medium">{picked?.token.label}</PopoverTitle>
        <PopoverDescription className="text-xs text-muted-foreground">
          {pickedSheet
            ? `The words after it become a note on ${sheetLabel(pickedSheet)}.`
            : pickedCommand?.fill
              ? "Finish the words after it, then press Enter."
              : "Enter runs this command."}
        </PopoverDescription>
        <div className="grid gap-0.5">
          <p className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">Change to</p>
          {commands
            .filter((command) => command.command.trim() !== picked?.token.value)
            .map((command) => (
              <button
                key={command.command}
                type="button"
                className="flex min-h-9 items-center gap-2 rounded-md px-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                onClick={() => replacePicked(commandToken(command))}
              >
                <SlashIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                {command.label.replace(/…$/, "")}
              </button>
            ))}
        </div>
        <button
          type="button"
          className="min-h-9 rounded-md border px-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => replacePicked(`${picked?.token.value ?? ""} `)}
        >
          Back to plain text
        </button>
      </PopoverContent>
    </Popover>
    </>
  );
}
