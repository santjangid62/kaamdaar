import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Rest destructuring is how the API routes drop secret OTP fields, so the
      // names that only exist to be omitted must not be reported.
      "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // local data + the OpenNext build workspace (huge, own node_modules):
    ".data/**",
    ".seed-demo.js",
    "tsconfig.tsbuildinfo",
  ]),
]);

export default eslintConfig;
