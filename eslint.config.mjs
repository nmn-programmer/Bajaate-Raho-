/*
 * Configure eslint.config for the project.
 * Keep build or development tool behavior in one place.
 * Read by the matching framework or package script.
 */

import { defineConfig } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "out/**",
      "src-tauri/target/**",
      "src-tauri/gen/**",
      "src-tauri/binaries/**",
      "dist/**",
      "bin/**",
      "build/**",
      "playwright-report/**",
      "test-results/**",
      "coverage/**",
    ],
  },
  ...next,
  {
    rules: {
      "@next/next/no-img-element": "off",
      "react-hooks/incompatible-library": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);
