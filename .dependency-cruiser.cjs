/** Layer rules. The reasons live in .claude/skills/architecture/SKILL.md. */
const tests = '\\.test\\.ts$';

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'core-is-pure',
      comment: 'src/core imports only src/core: no packages, no Node, no other layer.',
      severity: 'error',
      from: { path: '^src/core/', pathNot: tests },
      to: { pathNot: '^src/core/' },
    },
    {
      name: 'audio-and-sources-are-adapters',
      comment: 'Adapters know the core and themselves, never the UI, main or each other.',
      severity: 'error',
      from: { path: '^src/(audio|sources)/', pathNot: tests },
      to: { path: '^src/', pathNot: ['^src/core/', '^src/$1/'] },
    },
    {
      name: 'ui-sees-only-core',
      comment: 'The UI gets its adapters from main.ts, typed by core ports.',
      severity: 'error',
      from: { path: '^src/ui/', pathNot: tests },
      to: { path: '^src/', pathNot: ['^src/core/', '^src/ui/'] },
    },
    {
      name: 'nobody-imports-main',
      severity: 'error',
      from: {},
      to: { path: '^src/main\\.ts$' },
    },
    {
      name: 'site-never-imports-node-side',
      comment: 'PRD guardrail: the downloader must be impossible to bundle into GitHub Pages.',
      severity: 'error',
      from: { path: '^src/' },
      to: { path: '^(local-bridge|shared|scripts)/' },
    },
    {
      name: 'site-never-uses-node',
      severity: 'error',
      from: { path: '^src/', pathNot: tests },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'node-side-uses-only-core',
      severity: 'error',
      from: { path: '^(local-bridge|shared|scripts)/' },
      to: { path: '^src/', pathNot: '^src/core/' },
    },
    {
      name: 'shared-is-a-leaf',
      comment: 'shared/ serves the bridge and the scripts, so it cannot depend on either.',
      severity: 'error',
      from: { path: '^shared/' },
      to: { path: '^(local-bridge|scripts)/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-unresolvable', severity: 'error', from: {}, to: { couldNotResolve: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'svelte'] },
  },
};
