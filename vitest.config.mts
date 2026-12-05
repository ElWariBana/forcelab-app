import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // Components use the automatic JSX runtime (tsconfig "jsx": "react-jsx"). Vite 8
  // transforms with Oxc, which reads that setting from the tsconfig, so nothing is needed here.
  test: {
    environment: "node",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Logic tests run on node. A component test opts into a DOM with a
    // `// @vitest-environment jsdom` comment on its first line.
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      reportsDirectory: "coverage",
      // Scientific / business logic and validation: the code ISO/IEC 25010 asks us to prove.
      include: [
        "src/lib/math/**/*.ts",
        "src/lib/progression/{analytics,matching,goalActions}.ts",
        "src/lib/validation/**/*.ts",
        // Sprint 3: biomechanical engine and routine logic.
        "src/lib/science-engine/**/*.ts",
        "src/lib/routines/**/*.ts",
        // Sprint 3: the components that carry the audit and the routine editing.
        "src/components/routine/**/*.tsx",
        "src/app/routine-builder/RoutineBuilder.tsx",
        "src/app/goals/GoalForm.tsx",
        // The HTTP security policy is a security decision, so it is covered too.
        "next.config.ts",
      ],
      exclude: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts", "**/__tests__/**"],
      thresholds: {
        lines: 95,
        functions: 95,
        statements: 95,
        branches: 90,
      },
    },
  },
});
