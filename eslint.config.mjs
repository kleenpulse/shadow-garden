import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import local from "./lint/no-comments.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "public/agent/runtime/**",
    "public/agent/bridge/action-bridge.html",
    "brag-output*/**",
    ".netlify/**",
    ".vercel/**",
    ".impeccable/**",
  ]),
  {
    files: ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    ignores: ["components/ui/**"],
    plugins: { local },
    rules: { "local/no-comments": "error" },
  },
]);

export default eslintConfig;
