module.exports = {
  rules: {
    // Node runs the sources directly (type stripping), which needs `.ts`
    // import paths.
    "import/extensions": ["error", "ignorePackages", { ts: "always" }],
  },
};
