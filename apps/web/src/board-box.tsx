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
import { SlashIcon, XIcon } from "lucide-react";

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
  return (
    <TokenInput
      controller={controller}
      tokenDeletion="revert"
      onValueChange={(value, details) => {
        onText(boxText(value));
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
        <TokenInputToken className="mx-0.5 inline-flex items-center gap-1 rounded-full border border-phase/30 bg-phase/10 px-2 py-px align-baseline text-xs font-medium text-phase">
          <SlashIcon aria-hidden="true" className="size-3" />
          {token.label}
          <TokenInputTokenRemove className="inline-flex cursor-pointer rounded-full opacity-70">
            <XIcon aria-hidden="true" className="size-3" />
          </TokenInputTokenRemove>
        </TokenInputToken>
      )}
    >
      <TokenInputEditor
        aria-label="Tell the board"
        placeholder={placeholder}
        className="max-h-40 min-h-8 flex-1 overflow-y-auto whitespace-pre-wrap break-words px-1 py-1.5 text-sm leading-5 outline-none data-empty:before:pointer-events-none data-empty:before:text-muted-foreground data-empty:before:content-[attr(aria-placeholder)]"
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
  );
}
