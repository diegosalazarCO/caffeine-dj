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
      name: 'app-uses-only-core',
      comment:
        'The session reaches sound, screen and network through core ports, so it tests without them.',
      severity: 'error',
      from: { path: '^src/app/', pathNot: tests },
      to: { pathNot: '^src/(core|app)/' },
    },
    {
      name: 'adapters-are-independent',
      comment: 'Adapters know the core and themselves, never the app, the UI, main or each other.',
      severity: 'error',
      from: { path: '^src/(audio|sources|platform)/', pathNot: tests },
      to: { path: '^src/', pathNot: ['^src/core/', '^src/$1/'] },
    },
    {
      name: 'worklets-use-only-core',
      comment:
        'A worklet is bundled on its own and runs where there is no DOM and no package loader.',
      severity: 'error',
      from: { path: '^src/audio/worklets/', pathNot: tests },
      to: { pathNot: '^src/(core|audio/worklets)/' },
    },
    {
      name: 'ui-sees-only-app-and-core',
      comment: 'The UI shows the session. It gets its adapters from main.ts, typed by core ports.',
      severity: 'error',
      from: { path: '^src/ui/', pathNot: tests },
      to: { path: '^src/', pathNot: ['^src/(app|core|ui)/'] },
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
