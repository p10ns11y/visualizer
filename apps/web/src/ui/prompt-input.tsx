import { createTokenInputController, toText, TokenInput, TokenInputEditor } from "@ui-sdk/react/token-input";
import { useEffect, useState } from "react";

const label = "Describe what you want to make";

export function PromptInput({
  text,
  describedBy,
  onText,
  onSubmitBlocked,
}: {
  text: string;
  describedBy: string;
  onText: (text: string) => void;
  onSubmitBlocked: () => void;
}) {
  const [controller] = useState(createTokenInputController);
  useEffect(() => {
    if (window.matchMedia?.("(pointer: fine)").matches) controller.focus();
  }, [controller]);
  return (
    <div data-slot="prompt-input">
      <TokenInput
        controller={controller}
        value={text === "" ? [] : [text]}
        onValueChange={(next) => onText(toText(next))}
        onSubmit={onSubmitBlocked}
      >
        <TokenInputEditor aria-label={label} aria-describedby={describedBy} placeholder={label} />
      </TokenInput>
    </div>
  );
}
