import * as parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { Linter as MinimumLinter } from 'eslint-minimum';
import { describe, expect, it } from 'vitest';
import packageJson from '../package.json' with { type: 'json' };
import plugin from '../src/index.js';

it('enables every rule in the recommended config', () => {
  expect(Object.keys(plugin.configs.recommended.rules ?? {}).sort()).toEqual(
    Object.keys(plugin.rules)
      .map((name) => `cdk-ssm/${name}`)
      .sort(),
  );
});

it('tests against the lowest ESLint version that peerDependencies allows', () => {
  expect(packageJson.peerDependencies.eslint.split(' ')[0]).toBe(`^${MinimumLinter.version}`);
});

// The lowest version that peerDependencies allows, next to the version used for development.
describe.each([
  ['the minimum ESLint', MinimumLinter as unknown as typeof Linter],
  ['the current ESLint', Linter],
])('with %s', (_name, LinterClass) => {
  it('reports a problem through the recommended config', () => {
    const code = `import * as ssm from 'aws-cdk-lib/aws-ssm';
  new ssm.CfnDocument(scope, 'Doc', { name: 'my-doc', content });`;
    const messages = new LinterClass().verify(
      code,
      [{ files: ['**/*.ts'], languageOptions: { parser } }, plugin.configs.recommended],
      'stack.ts',
    );
    expect(messages.map((message) => message.ruleId)).toEqual(['cdk-ssm/document-update-method']);
  });

  it('can be combined with a config that registers the plugin itself', () => {
    const configs = [{ plugins: { 'cdk-ssm': plugin } }, plugin.configs.recommended];
    expect(() => new LinterClass().verify('', configs)).not.toThrow();
  });
});
