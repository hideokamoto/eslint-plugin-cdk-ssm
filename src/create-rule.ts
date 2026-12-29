import type { Rule } from 'eslint';

const DOCS = 'https://github.com/hideokamoto/eslint-plugin-cdk-ssm/blob/main/docs/rules';

export function createRule(
  name: string,
  description: string,
  meta: Pick<Rule.RuleMetaData, 'messages' | 'hasSuggestions'>,
  create: Rule.RuleModule['create'],
): Rule.RuleModule {
  return {
    meta: {
      type: 'problem',
      docs: { description, recommended: true, url: `${DOCS}/${name}.md` },
      schema: [],
      ...meta,
    },
    create,
  };
}
