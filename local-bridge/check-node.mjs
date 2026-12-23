// Plain JavaScript on purpose: an old Node cannot read the TypeScript files, and would answer the
// owner with a stack trace. Runs before every command in package.json that starts the bridge.
if (!process.features.typescript) {
  console.error(
    `Your Node is too old (${process.versions.node}). Paste this, then try again:\n\n  brew upgrade node\n`,
  );
  process.exit(1);
}
