import type { SourceCode } from 'eslint';
import type * as ESTree from 'estree';
import {
  type AnyNode,
  findProperty,
  isCdkClass,
  memberName,
  objectArgument,
  resolve,
} from '../ast.js';
import { createRule } from '../create-rule.js';

const ACTION = 'ssm:StartAutomationExecution';
const RESOURCE_TYPES = ['document', 'automation-execution'] as const;
type ResourceType = (typeof RESOURCE_TYPES)[number];

/** Stands for a `${...}` whose value is not known. */
const UNKNOWN = '\0';

/**
 * The strings in an array (or a single string), with `${...}` replaced by UNKNOWN.
 * An element whose value cannot be known is `undefined`.
 */
function strings(
  sourceCode: SourceCode,
  node: AnyNode,
  parents: ESTree.Node[] = [],
): (string | undefined)[] {
  const value = resolve(sourceCode, node);
  // An array that contains itself.
  if (value && parents.includes(value)) return [undefined];
  if (value?.type === 'Literal' && typeof value.value === 'string') return [value.value];
  if (value?.type === 'TemplateLiteral') {
    return [value.quasis.map((quasi) => quasi.value.cooked ?? UNKNOWN).join(UNKNOWN)];
  }
  if (value?.type === 'ArrayExpression') {
    return value.elements.flatMap((element) => {
      if (!element) return [];
      const item = element.type === 'SpreadElement' ? element.argument : element;
      return strings(sourceCode, item, [...parents, value]);
    });
  }
  return [undefined];
}

/** Whether an ARN can cover resources of the type. Unknown parts count as covering. */
function mayCover(arn: string, type: ResourceType): boolean {
  const parts = arn.split(':');
  if (parts.length < 6) return /[*?\0]/.test(arn);
  const resource = parts.slice(5).join(':');
  const known = resource.split(/[*?\0]/, 1)[0] ?? '';
  return known.startsWith(`${type}/`) || (known !== resource && `${type}/`.startsWith(known));
}

function isAllow(statement: ESTree.ObjectExpression): boolean {
  const effect = findProperty(statement, 'effect');
  if (!effect) return true;
  if (effect === 'unknown') return false;
  return effect.value.type === 'MemberExpression' && memberName(effect.value) === 'ALLOW';
}

export default createRule(
  'start-automation-resources',
  'Require both document and automation-execution ARNs for `ssm:StartAutomationExecution`',
  {
    messages: {
      missing:
        '`ssm:StartAutomationExecution` is authorized against both the document and the execution it creates. Add {{missing}} to the resources, or the call fails with AccessDenied.',
    },
  },
  (context) => {
    const statements: { node: ESTree.Property; missing: ResourceType[] }[] = [];
    return {
      NewExpression(node) {
        if (!isCdkClass(context.sourceCode, node.callee, 'iam', 'PolicyStatement')) return;
        const statement = objectArgument(context.sourceCode, node, 0);
        const actions = statement && findProperty(statement, 'actions');
        const resources = statement && findProperty(statement, 'resources');
        if (!actions || actions === 'unknown' || !resources || resources === 'unknown') return;
        if (!isAllow(statement)) return;
        if (!strings(context.sourceCode, actions.value).includes(ACTION)) return;
        const arns = strings(context.sourceCode, resources.value);
        const missing = RESOURCE_TYPES.filter(
          (type) => !arns.some((arn) => arn === undefined || mayCover(arn, type)),
        );
        statements.push({ node: resources, missing });
      },
      'Program:exit'() {
        // The two resource types may be split across statements.
        const missingEverywhere = RESOURCE_TYPES.filter((type) =>
          statements.every((statement) => statement.missing.includes(type)),
        );
        for (const statement of statements) {
          const missing = statement.missing.filter((type) => missingEverywhere.includes(type));
          if (missing.length === 0) continue;
          context.report({
            node: statement.node,
            messageId: 'missing',
            data: {
              missing: missing
                .map((type) => `\`arn:aws:ssm:<region>:<account>:${type}/...\``)
                .join(' and '),
            },
          });
        }
      },
    };
  },
);
