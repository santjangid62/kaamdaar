// Regenerates src/lib/botKnowledgeData.ts from the training markdown.
// Run: node scripts/build-bot-knowledge.mjs
import { readFileSync, writeFileSync } from "node:fs";

const source = readFileSync("content/Kaamdaar_Bot_Training_Knowledge_Base_HI_EN.md", "utf8");
const escaped = source.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
const out = `// Generated from content/Kaamdaar_Bot_Training_Knowledge_Base_HI_EN.md. Do not edit by hand.\nexport const BOT_KNOWLEDGE = \`${escaped}\`;\n`;
writeFileSync("src/lib/botKnowledgeData.ts", out);
console.log(`wrote src/lib/botKnowledgeData.ts (${out.length} chars)`);
