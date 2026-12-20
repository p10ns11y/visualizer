export function resolveTemplateIdea(existingText: string, templateIdea: string): string {
  return existingText.trim().length > 0 ? existingText : templateIdea;
}
