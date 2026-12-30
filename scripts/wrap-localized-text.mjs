// Rewrites Flutter sources so every file renders Text through the Hindi-aware
// wrapper in lib/core/tr_text.dart.
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname, sep } from "node:path";

const apps = ["apps/customer_app/lib", "apps/provider_app/lib"];
const MATERIAL = "import 'package:flutter/material.dart';";

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".dart")) out.push(p);
  }
  return out;
}

for (const root of apps) {
  for (const file of walk(root)) {
    let source = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    const changed = source.includes(MATERIAL);
    if (!changed) continue;
    if (source.includes("core/tr_text.dart") || source.includes("'tr_text.dart'")) continue;
    let rel = relative(dirname(file), join(root, "core", "tr_text.dart")).split(sep).join("/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    source = source.replace(MATERIAL, `${MATERIAL} hide Text;\nimport '${rel}';`);
    writeFileSync(file, source);
    console.log("wrapped", file);
  }
}
