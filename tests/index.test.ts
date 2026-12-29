import * as parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { expect, it } from 'vitest';
import plugin from '../src/index.js';

it('enables every rule in the recommended config', () => {
  expect(Object.keys(plugin.configs.recommended.rules ?? {}).sort()).toEqual(
    Object.keys(plugin.rules)
      .map((name) => `cdk-ssm/${name}`)
      .sort(),
  );
});

it('reports a problem through the recommended config', () => {
  const code = `import * as ssm from 'aws-cdk-lib/aws-ssm';
new ssm.CfnDocument(scope, 'Doc', { name: 'my-doc', content });`;
  const messages = new Linter().verify(
    code,
    [{ files: ['**/*.ts'], languageOptions: { parser } }, plugin.configs.recommended],
    'stack.ts',
  );
  expect(messages.map((message) => message.ruleId)).toEqual(['cdk-ssm/document-update-method']);
});

it('can be combined with a config that registers the plugin itself', () => {
  const configs = [{ plugins: { 'cdk-ssm': plugin } }, plugin.configs.recommended];
  expect(() => new Linter().verify('', configs)).not.toThrow();
});
