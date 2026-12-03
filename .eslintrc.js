module.exports = {
  root: true,
  // Bundler installs Ruby gems (with vendored JS assets) into vendor/bundle.
  ignorePatterns: ["vendor/"],
  extends: "universe/native",
  parser: "@typescript-eslint/parser",
  plugins: ["@typescript-eslint"],
  overrides: [
    {
      files: ["*.ts", "*.tsx"],
      rules: {
        "@typescript-eslint/no-shadow": ["error"],
        "no-shadow": "off",
        "no-undef": "off",
        "react/jsx-curly-brace-presence": ["error", "always"],
      },
    },
    {
      files: ["*"],
      rules: {
        quotes: ["error", "double"],
      },
    },
  ],
};
