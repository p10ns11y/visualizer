import { definePlugin, defineRule } from "vite-plus/lint/plugins";

const RAW_CONTROLS = new Set(["button", "input", "select", "dialog", "textarea"]);
const ARBITRARY_TW = /(?:^|[\s"'`])(?:[a-z0-9@/_-]+:)*(?:[a-z]+-[\[#]|\[[a-z-]+:)/;
const CHILD_MARGIN = /(?:^|[\s"'`])(?:[a-z0-9@/_-]+:)*(?:mt|mb|ml|mr)-[0-9]/;

function walkStrings(node, visit) {
  if (!node || typeof node !== "object") return;
  if (node.type === "Literal" && typeof node.value === "string") {
    visit(node, node.value);
    return;
  }
  if (node.type === "TemplateElement" && typeof node.value?.raw === "string") {
    visit(node, node.value.raw);
    return;
  }
  if (node.type === "TemplateLiteral") {
    for (const q of node.quasis ?? []) walkStrings(q, visit);
    for (const e of node.expressions ?? []) walkStrings(e, visit);
    return;
  }
  if (node.type === "JSXExpressionContainer") {
    walkStrings(node.expression, visit);
    return;
  }
  if (node.type === "CallExpression") {
    for (const a of node.arguments ?? []) walkStrings(a, visit);
    return;
  }
  if (node.type === "LogicalExpression" || node.type === "BinaryExpression") {
    walkStrings(node.left, visit);
    walkStrings(node.right, visit);
    return;
  }
  if (node.type === "ConditionalExpression") {
    walkStrings(node.consequent, visit);
    walkStrings(node.alternate, visit);
    return;
  }
  if (node.type === "ArrayExpression") {
    for (const e of node.elements ?? []) walkStrings(e, visit);
    return;
  }
  if (node.type === "ObjectExpression") {
    for (const p of node.properties ?? []) walkStrings(p.value, visit);
    return;
  }
}

const checkClassStrings = (pattern, message) =>
  defineRule({
    meta: { type: "problem", docs: { description: message } },
    create(context) {
      const scan = (node) =>
        walkStrings(node, (leaf, text) => {
          if (pattern.test(text)) context.report({ node: leaf, message });
        });
      return {
        JSXAttribute(node) {
          if (node.name?.name === "className") scan(node.value);
        },
        CallExpression(node) {
          if (node.callee?.type === "Identifier" && (node.callee.name === "cn" || node.callee.name === "cva"))
            for (const a of node.arguments) scan(a);
        },
      };
    },
  });

export default definePlugin({
  meta: { name: "ui" },
  rules: {
    "no-raw-html-controls": defineRule({
      meta: { type: "problem", docs: { description: "Disallow raw HTML form/dialog controls outside @/ui adapters." } },
      create(context) {
        return {
          JSXOpeningElement(node) {
            const name = node.name?.type === "JSXIdentifier" ? node.name.name : "";
            if (RAW_CONTROLS.has(name))
              context.report({
                node,
                message: `Use the ${name[0].toUpperCase()}${name.slice(1)} primitive from @/ui instead of raw <${name}>.`,
              });
          },
        };
      },
    }),
    "no-arbitrary-tailwind": checkClassStrings(
      ARBITRARY_TW,
      "Avoid arbitrary Tailwind brackets (e.g. p-[13px], bg-[#fff], text-[11px]). Use semantic tokens or classes in index.css.",
    ),
    "no-child-margins": checkClassStrings(
      CHILD_MARGIN,
      "Child margin utilities (mt-*, mb-*, ml-*, mr-*) fight shared layout rhythm. Own the gap on Stack, Inline, or a parent flex/grid container.",
    ),
    "no-direct-ui-sdk": defineRule({
      meta: {
        type: "problem",
        docs: { description: "Import UI primitives from @/ui instead of @ui-sdk/* or @radix-ui/* directly." },
      },
      create(context) {
        return {
          ImportDeclaration(node) {
            const src = node.source?.value;
            if (typeof src === "string" && (src.startsWith("@ui-sdk/") || src.startsWith("@radix-ui/"))) {
              context.report({ node: node.source, message: `Import from @/ui instead of "${src}".` });
            }
          },
        };
      },
    }),
  },
});
