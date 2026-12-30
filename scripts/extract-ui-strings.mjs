// Lists unique UI string literals from a Flutter app so they can be translated.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith(".dart")) out.push(p);
  }
  return out;
}
const skip = /^(https?:|\/|#|[a-z_]+[A-Za-z]*[._]|package:|assets\/|android|com\.|[A-Za-z0-9_-]+$)/;
const found = new Set();
const re = /(['"])((?:\\.|(?!\1).){2,180})\1/g;
for (const file of walk(root)) {
  if (file.includes("tr_text.dart")) continue;
  const source = readFileSync(file, "utf8");
  for (const line of source.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("import ") || trimmed.startsWith("//") || trimmed.startsWith("///")) continue;
    if (/^\s*(static const|const) [A-Za-z_]+Key|_key =|SharedPreferences|prefs\.|getString|setString/.test(line)) continue;
    if (/Text\(['"]/.test(line) || /(label|hintText|labelText|title|subtitle|message|tooltip|content|name|placeholder|semanticLabel|header|desc|description|text)\s*:\s*['"]/.test(line) || /^\s*['"][A-Z][^'"]*['"],?\s*$/.test(line) || /labelText:|hintText:|helperText:/.test(line)) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line))) {
        const s = m[2];
        if (s.length < 2 || skip.test(s)) continue;
        if (!/[A-Za-z]/.test(s)) continue;
        if (!/[ A-Z]/.test(s)) continue;
        found.add(s);
      }
    }
  }
}
const list = [...found].sort((a, b) => a.localeCompare(b));
console.log(JSON.stringify(list, null, 0).replace(/","/g, '",\n"'));
console.error("count", list.length);
