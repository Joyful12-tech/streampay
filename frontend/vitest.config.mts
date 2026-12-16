import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Pure suites run in the node environment; component specs opt into jsdom
// with a per-file `// @vitest-environment jsdom` pragma.
//
// Vitest suites use the `.spec.ts` / `.spec.tsx` extension; every other
// `*.test.ts` in this package runs on the Node built-in test runner
// (`node --test`), which does not discover `.spec.*` files — so the two
// runners can never pick up each other's files.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.spec.ts", "components/**/*.spec.tsx"],
// Pure suites run in Node; component suites opt into jsdom per file.
// Vitest owns `.spec.ts`/`.spec.tsx`, while `node --test` owns `*.test.ts`.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.spec.ts", "tests/**/*.spec.ts", "components/**/*.spec.tsx"],
  },
});
