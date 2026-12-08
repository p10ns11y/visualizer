import { templateIds, templateUses, TemplateChoiceSchema, type TemplateChoice, type TemplateId } from "@visualizer/core";
import { ChoiceCards } from "./choice-cards.js";

const templateLabels: Record<TemplateId, string> = { boilerplate: "Boilerplate" };
const useLabels: Record<TemplateChoice["use"], string> = { "as-is": "Use as-is", trim: "Let the model trim it" };

/** The template choice at the canvas edge: preselected, so the core path gains no click. */
export function TemplateStrip({ template, onTemplate }: { template: TemplateChoice; onTemplate: (next: TemplateChoice) => void }) {
  return (
    <div className="template-strip" data-template-strip="">
      <span className="micro" id="template-label">
        Start from
      </span>
      <ChoiceCards
        labelledBy="template-label"
        value={template.id}
        options={templateIds.map((id) => ({ value: id, label: templateLabels[id] }))}
        scope="template"
        own={false}
        onChoose={(id) => onTemplate(TemplateChoiceSchema.parse({ ...template, id }))}
      />
      <span className="sr-only" id="template-use-label">
        What happens to it
      </span>
      <ChoiceCards
        labelledBy="template-use-label"
        value={template.use}
        options={templateUses.map((use) => ({ value: use, label: useLabels[use] }))}
        scope="use"
        own={false}
        onChoose={(use) => onTemplate(TemplateChoiceSchema.parse({ ...template, use }))}
      />
    </div>
  );
}
