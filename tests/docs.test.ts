import { readdirSync, readFileSync } from 'node:fs';
import parser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import plugin from '../src/index.js';

const IMPORTS =
  "import * as iam from 'aws-cdk-lib/aws-iam'; import * as ssm from 'aws-cdk-lib/aws-ssm';";
const DIR = new URL('../docs/rules/', import.meta.url);

/** The first code block under a heading of a rule's documentation. */
function example(file: string, heading: string): string {
  const text = readFileSync(new URL(file, DIR), 'utf8');
  const code = text.split(`## ${heading}\n`)[1]?.match(/```ts\n([\s\S]*?)```/)?.[1];
  if (!code) throw new Error(`${file} has no example under "${heading}"`);
  return `${IMPORTS}\n${code}`;
}

function lint(code: string) {
  return new Linter()
    .verify(code, [{ languageOptions: { parser } }, plugin.configs.recommended])
    .map(({ ruleId, message }) => ruleId ?? message);
}

describe('documentation', () => {
  const files = readdirSync(DIR);

  it('covers every rule', () => {
    expect(files.sort()).toEqual(
      Object.keys(plugin.rules)
        .map((name) => `${name}.md`)
        .sort(),
    );
  });

  it.each(files)('has examples that behave as described: %s', (file) => {
    const rule = `cdk-ssm/${file.replace('.md', '')}`;
    expect(lint(example(file, 'Incorrect'))).toContain(rule);
    expect(lint(example(file, 'Correct'))).toEqual([]);
  });
});
