import { FileInput, FileInputTrigger, formatFileSize } from "@ui-sdk/react/file-input";
import { Toggle } from "@ui-sdk/react/toggle";
import { createTokenInputController, toText, TokenInput, TokenInputEditor } from "@ui-sdk/react/token-input";
import { useEffect, useState } from "react";
import { attachAccept, attachmentLimit, refuseAttachment, type AttachRefusal, type Attachment, type AttachmentMeta, type Start } from "@visualizer/core";
import { useDictation } from "./dictation.js";

const label = "Describe what you want to make";
const fileOnlyLabel = "Say what to make from this file";
const refusalNote: Record<AttachRefusal, string> = {
  type: "",
  name: "",
  duplicate: " (already attached)",
  limit: ` (${attachmentLimit} files at most)`,
};
const privacyNote = "Dictation uses your browser's speech service, which may send audio to its provider.";

function FileItem({ file, onDetach }: { file: Attachment; onDetach: (name: string) => void }) {
  return (
    <li className="start-file" data-lost={file.lost ? "" : undefined}>
      <span className="start-file-name">{file.name}</span>
      <span className="start-file-meta">{file.lost ? "Lost after reload. Attach it again." : formatFileSize(file.size)}</span>
      <button type="button" aria-label={`Remove ${file.name}`} onClick={() => onDetach(file.name)}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    </li>
  );
}

export function PromptInput({
  start,
  describedBy,
  onText,
  onAttach,
  onDetach,
  onNotice,
  onSubmitBlocked,
}: {
  start: Start;
  describedBy: string;
  onText: (text: string) => void;
  onAttach: (meta: AttachmentMeta) => void;
  onDetach: (name: string) => void;
  onNotice: (message: string) => void;
  onSubmitBlocked: () => void;
}) {
  const [controller] = useState(createTokenInputController);
  const [refused, setRefused] = useState<string[]>([]);
  const voice = useDictation(start.draft, onText, onNotice);
  useEffect(() => {
    if (window.matchMedia?.("(pointer: fine)").matches) controller.focus();
  }, [controller]);
  const fileOnly = start.draft.trim() === "" && start.attachments.length > 0;
  return (
    <div data-slot="prompt-input">
      <TokenInput
        controller={controller}
        value={start.draft === "" ? [] : [start.draft]}
        onValueChange={(next) => onText(toText(next))}
        onSubmit={onSubmitBlocked}
      >
        <TokenInputEditor aria-label={label} aria-describedby={describedBy} placeholder={fileOnly ? fileOnlyLabel : label} />
      </TokenInput>
      {start.attachments.length > 0 ? (
        <ul className="start-files" aria-label="Attached files">
          {start.attachments.map((file) => (
            <FileItem key={file.name} file={file} onDetach={onDetach} />
          ))}
        </ul>
      ) : null}
      {refused.length > 0 ? <p className="start-refused">{`Not accepted: ${refused.join(", ")}`}</p> : null}
      <div className="start-tools">
        <FileInput
          multiple
          value={[]}
          accept={attachAccept}
          validate={(file, { accepted }) =>
            refuseAttachment(
              { ...start, attachments: [...start.attachments, ...accepted.map((item) => ({ name: item.name, mime: item.type, size: item.size, lost: false }))] },
              { name: file.name, mime: file.type, size: file.size },
            )
          }
          onValueChange={(_, { added }) => {
            for (const file of added) onAttach({ name: file.name, mime: file.type, size: file.size });
            if (added.length > 0) {
              setRefused([]);
              onNotice(`File attached ${added.map((file) => file.name).join(", ")}`);
            }
          }}
          onReject={(rejected) => {
            const lines = rejected.map(({ file, reasons }) => `${file.name}${refusalNote[reasons.find((reason): reason is AttachRefusal => reason in refusalNote) ?? "type"]}`);
            setRefused(lines);
            onNotice(`Not accepted: ${lines.join(", ")}`);
          }}
        >
          <FileInputTrigger>Attach a file</FileInputTrigger>
        </FileInput>
        {voice.supported ? (
          <Toggle pressed={voice.listening} onPressedChange={voice.toggle} aria-describedby="start-privacy">
            {voice.listening ? "Listening" : "Dictate"}
          </Toggle>
        ) : null}
      </div>
      {voice.supported ? (
        <p id="start-privacy" className="start-privacy">
          {privacyNote}
        </p>
      ) : null}
    </div>
  );
}
