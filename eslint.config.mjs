import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const config = [
  ...compat.extends("next/core-web-vitals"),
  { ignores: [".next/**", ".notebooks/**", "node_modules/**", "coverage/**"] },
];

export default config;
