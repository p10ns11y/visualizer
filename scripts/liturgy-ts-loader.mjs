export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ERR_UNSUPPORTED_DIR_IMPORT") {
      throw error;
    }
    const relative = specifier.startsWith("./") || specifier.startsWith("../");
    const bare =
      relative &&
      !specifier.endsWith(".ts") &&
      !specifier.endsWith(".js") &&
      !specifier.endsWith(".mjs") &&
      !specifier.endsWith(".json") &&
      !specifier.endsWith(".node");
    if (!bare) throw error;
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      throw error;
    }
  }
}
