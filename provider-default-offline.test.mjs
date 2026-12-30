import { promises as fs } from "node:fs";

const route = await fs.readFile("src/app/api/providers/me/route.ts", "utf8");
if (!route.includes('availabilityStatus: "offline"')) {
  throw new Error("provider creation does not default to offline");
}
console.log("PASS: provider creation defaults to offline");
