import { SlashIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuItem,
  TriggerMenuList,
  type Token,
  type TokenInputController,
  type TokenInputValue,
} from "@/ui";

export type BoardCommand = {
  label: string;
  command: string;
  fill?: boolean;
  disabled?: boolean;
  hint?: string;
  keywords?: string[];
};
export type Route = { sheet: "app" | "system" | "connections"; start: number; end: number; rest: string };

const SHEET_LABEL: Record<string, string> = { app: "App", system: "System", connections: "Connections" };
const ROUTE = /\b(?:on|to|in)\s+(?:the\s+)?(app|system|connections)(?:\s+sheet)?\b/gi;

export const sheetLabel = (sheet: string) => SHEET_LABEL[sheet] ?? sheet;
export const commandToken = (c: BoardCommand): Token => ({
  type: "command",
  value: c.command.trim(),
  label: c.label.replace(/…$/, ""),
});
export const boxText = (value: TokenInputValue) =>
  value
    .map((p) => (typeof p === "string" ? p : ` ${p.value} `))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

export function pillFor(value: TokenInputValue, commands: BoardCommand[]): TokenInputValue | null {
  if (value.length !== 1 || typeof value[0] !== "string") return null;
  const text = value[0];
  const lower = text.toLowerCase();
  const match = [...commands]
    .filter((c) => !c.disabled)
    .sort((a, b) => b.command.trim().length - a.command.trim().length)
    .find((c) => lower.startsWith(`${c.command.trim().toLowerCase()} `));
  return match ? [commandToken(match), ` ${text.slice(match.command.trim().length).replace(/^\s+/, "")}`] : null;
}

export function routeOf(text: string): Route | null {
  const last = [...text.matchAll(ROUTE)].at(-1);
  if (last?.index === undefined) return null;
  const start = last.index;
  const end = start + last[0].length;
  const rest = `${text.slice(0, start)} ${text.slice(end)}`
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
  return rest ? { sheet: (last[1] ?? "").toLowerCase() as Route["sheet"], start, end, rest } : null;
}

function paintRoute(editor: HTMLElement | null, value: TokenInputValue) {
  const registry = (globalThis.CSS as unknown as { highlights?: Map<string, unknown> } | undefined)?.highlights;
  const HighlightCtor =
    (globalThis.CSS as unknown as { Highlight?: new (...r: Range[]) => unknown } | undefined)?.Highlight ??
    (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!registry || !HighlightCtor) return;
  registry.delete("board-route");
  if (!editor || value.some((p) => typeof p !== "string")) return;
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let text = "";
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push(n as Text);
    text += n.textContent ?? "";
  }
  const route = routeOf(text);
  if (!route) return;
  const range = document.createRange();
  let seen = 0;
  for (const node of nodes) {
    const len = node.textContent?.length ?? 0;
    if (route.start >= seen && route.start <= seen + len) range.setStart(node, route.start - seen);
    if (route.end >= seen && route.end <= seen + len) {
      range.setEnd(node, route.end - seen);
      break;
    }
    seen += len;
  }
  registry.set("board-route", new HighlightCtor(range));
}

export function BoardBox({
  controller,
  commands,
  placeholder,
  onText,
  onSend,
  onPaste,
}: {
  controller: TokenInputController;
  commands: BoardCommand[];
  placeholder: string;
  onText: (text: string) => void;
  onSend: (text: string) => void;
  onPaste?: (files: FileList) => void;
}) {
  const byValue = new Map(commands.map((c) => [c.command.trim(), c]));
  const items = commands.map((c) => ({
    value: c.command.trim(),
    label: c.label.replace(/…$/, ""),
    disabled: c.disabled,
    keywords: c.keywords,
  }));
  const editorRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ token: Token; anchor: HTMLElement } | null>(null);
  useEffect(() => () => paintRoute(null, []), []);

  const replacePicked = (next: Token | string) => {
    if (!picked) return;
    controller.setValue(
      controller.getValue().map((p) => (typeof p !== "string" && p.id === picked.token.id ? next : p)),
    );
    setPicked(null);
    controller.focus({ at: "end" });
  };
  const pickedCmd = picked ? commands.find((c) => c.command.trim() === picked.token.value) : undefined;
  const pickedSheet = picked?.token.value.match(/^note to (\w+)/)?.[1];

  return (
    <>
      <TokenInput
        controller={controller}
        tokenDeletion="revert"
        onValueChange={(value, details) => {
          onText(boxText(value));
          requestAnimationFrame(() => paintRoute(editorRef.current, controller.getValue()));
          if (details.reason === "input-change") {
            const pilled = pillFor(value, commands);
            if (pilled) queueMicrotask(() => controller.setValue(pilled));
          }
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
            onClick={(e) => {
              if ((e.target as Element).closest('[data-slot="token-input-token-remove"]')) return;
              setPicked({ token, anchor: e.currentTarget });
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
          className="board-editor max-h-28 min-h-9 min-w-0 flex-1 overflow-y-auto rounded-none border-0 bg-transparent px-1 py-2 text-sm leading-5 break-words whitespace-pre-wrap shadow-none outline-none"
          onPaste={(e) => {
            if (onPaste && e.clipboardData.files.length > 0) onPaste(e.clipboardData.files);
          }}
        />
        <TriggerMenu triggers={[{ char: "/", boundary: "start", type: "command", items }]}>
          <TriggerMenuContent className="z-50 min-w-48 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
            <TriggerMenuEmpty className="px-2 py-1.5 text-muted-foreground">
              No command like that. Enter adds it as a note.
            </TriggerMenuEmpty>
            <TriggerMenuList>
              {(state) =>
                (state.items as { value: string; label: string; disabled?: boolean }[]).map((item) => {
                  const cmd = byValue.get(item.value);
                  return (
                    <TriggerMenuItem
                      key={item.value}
                      value={item.value}
                      label={item.label}
                      disabled={item.disabled}
                      aria-description={cmd?.hint}
                      className="flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-md px-2 data-disabled:cursor-not-allowed data-disabled:opacity-60 data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                    >
                      <span className="flex items-center gap-2">
                        <SlashIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                        <span>{item.label}</span>
                      </span>
                      {cmd?.hint ? (
                        <span data-slot="hint" className="text-xs text-muted-foreground">
                          {cmd.hint}
                        </span>
                      ) : null}
                    </TriggerMenuItem>
                  );
                })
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
              : pickedCmd?.fill
                ? "Finish the words after it, then press Enter."
                : "Enter runs this command."}
          </PopoverDescription>
          <div className="grid gap-0.5">
            <p className="text-micro font-mono tracking-wide text-muted-foreground uppercase">Change to</p>
            {commands
              .filter((c) => c.command.trim() !== picked?.token.value)
              .map((c) => (
                <Button
                  key={c.command}
                  type="button"
                  variant="ghost"
                  disabled={c.disabled}
                  title={c.hint}
                  aria-description={c.hint}
                  className="min-h-9 justify-between gap-2 px-2 text-left font-normal"
                  onClick={() => replacePicked(commandToken(c))}
                >
                  <span className="flex items-center gap-2">
                    <SlashIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                    <span>{c.label.replace(/…$/, "")}</span>
                  </span>
                  {c.hint ? <span className="text-xs text-muted-foreground">{c.hint}</span> : null}
                </Button>
              ))}
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-9 justify-start px-2 text-left font-normal"
            onClick={() => replacePicked(`${picked?.token.value ?? ""} `)}
          >
            Back to plain text
          </Button>
        </PopoverContent>
      </Popover>
    </>
  );
}
