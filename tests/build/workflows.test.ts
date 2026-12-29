import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FOLDER = '.github/workflows';
const workflows = Object.fromEntries(
  readdirSync(FOLDER).map((name) => [name, readFileSync(`${FOLDER}/${name}`, 'utf8')]),
);

/** What starts a workflow: the names on the second level below `on`. */
const startsOf = (workflow: string): string[] =>
  [...(/^on:\n((?: .*\n|\n)+)/m.exec(workflow)?.[1] ?? '').matchAll(/^ {2}(\w+):/gm)].map(
    ([, name]) => name!,
  );

describe('the workflows on GitHub', () => {
  it('publish only when the user starts it and has approved it', () => {
    const deploy = workflows['deploy.yml']!;
    expect(startsOf(deploy)).toEqual(['workflow_dispatch']);
    expect(deploy).toContain('    environment: production\n');
    const publishing = Object.keys(workflows).filter((name) =>
      /release\/deploy\.ts|wrangler deploy(?! --dry-run)/.test(workflows[name]!),
    );
    expect(publishing).toEqual(['deploy.yml']);
  });

  it('check every push and every proposal, without any key', () => {
    expect(startsOf(workflows['check.yml']!)).toEqual(['push', 'pull_request']);
    expect(workflows['check.yml']).not.toContain('secrets.');
  });

  it('leave out no scenario when several computers share them', () => {
    const { jobs } = parse(workflows['check.yml']!) as {
      jobs: { scenarios: { strategy: { matrix: { part: { tests: string }[] } } } };
    };
    const parts = jobs.scenarios.strategy.matrix.part.map(({ tests }) => tests);
    const alone = parts.filter((tests) => !tests.includes('--shard'));
    expect(alone).toHaveLength(1);
    const count = parts.length - 1;
    expect(parts.filter((tests) => tests.includes('--shard'))).toEqual(
      Array.from(
        { length: count },
        (_, index) => `--grep-invert ${alone[0]} --shard=${index + 1}/${count}`,
      ),
    );
  });

  it('never put anything of the user where everybody can download it', () => {
    for (const [name, workflow] of Object.entries(workflows)) {
      if (workflow.includes('secrets.')) expect(workflow, name).not.toMatch(/artifact|cache@/);
    }
  });

  it('use the version of Node that the project names', () => {
    for (const [name, workflow] of Object.entries(workflows)) {
      const setups = workflow.match(/actions\/setup-node@/g) ?? [];
      expect(workflow.match(/node-version-file: \.nvmrc\n/g), name).toHaveLength(setups.length);
    }
  });

  it('use foreign code only in the version that was looked at, and with as few rights as possible', () => {
    for (const [name, workflow] of Object.entries(workflows)) {
      const used = [...workflow.matchAll(/uses: (.+)/g)].map(([, action]) => action);
      expect(used.length, name).toBeGreaterThan(0);
      for (const action of used) expect(action, name).toMatch(/@[\da-f]{40} # v\d+\.\d+\.\d+$/);
      expect(workflow, name).toContain('\npermissions: {}\n');
      expect(workflow, name).not.toMatch(/: write/);
    }
  });
});
