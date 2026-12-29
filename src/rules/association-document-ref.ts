import type { Rule, SourceCode } from 'eslint';
import type * as ESTree from 'estree';
import {
  type AnyNode,
  findProperty,
  isCdkClass,
  memberName,
  membersOfStored,
  objectArgument,
  possibleValues,
  unwrap,
} from '../ast.js';
import { createRule } from '../create-rule.js';

/** The `new CfnDocument(...)` expressions that a value refers to, if it is nothing else. */
function documentsOf(sourceCode: SourceCode, node: AnyNode, from: Rule.Node) {
  const values = possibleValues(sourceCode, node, from);
  const areDocuments = values?.every(
    (value) =>
      value.type === 'NewExpression' && isCdkClass(sourceCode, value.callee, 'ssm', 'CfnDocument'),
  );
  return areDocuments ? values : undefined;
}

/**
 * Whether `association.addDependency(document)` or `association.node.addDependency(document)`
 * keeps the order. A dependency on something unknown counts, since it may be the document.
 */
function hasExplicitDependency(
  sourceCode: SourceCode,
  association: Rule.Node,
  documents: ESTree.Node[],
): boolean {
  return membersOfStored(sourceCode, association).some((stored) => {
    let member: Rule.Node = stored;
    if (memberName(stored) === 'node') member = member.parent;
    if (member.type !== 'MemberExpression') return false;
    if (!['addDependency', 'addDependsOn'].includes(memberName(member) ?? '')) return false;
    const call = member.parent;
    if (call.type !== 'CallExpression' || call.callee !== member) return false;
    return call.arguments.some((argument) => {
      if (argument.type === 'SpreadElement') return true;
      const values = possibleValues(sourceCode, argument, association);
      return (
        !values ||
        values.some((value) => value.type !== 'NewExpression' || documents.includes(value))
      );
    });
  });
}

/** Source text that can be followed by `.ref`. */
function objectText(sourceCode: SourceCode, node: AnyNode): string {
  const text = sourceCode.getText(node as ESTree.Node);
  const needsParentheses = ['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion'];
  return needsParentheses.includes(node.type) ? `(${text})` : text;
}

export default createRule(
  'association-document-ref',
  'Require `document.ref` instead of `document.name` in SSM associations',
  {
    hasSuggestions: true,
    messages: {
      useRef:
        '`.name` becomes a plain string in the template, so CloudFormation may create the association before the document and fail. Use `.ref`, which also creates the dependency.',
      suggest: 'Use `.ref`.',
    },
  },
  (context) => ({
    NewExpression(node) {
      if (!isCdkClass(context.sourceCode, node.callee, 'ssm', 'CfnAssociation')) return;
      const props = objectArgument(context.sourceCode, node, 2);
      const name = props && findProperty(props, 'name');
      if (!name || name === 'unknown') return;
      const value = unwrap(name.value);
      if (value.type !== 'MemberExpression' || memberName(value) !== 'name') return;
      const documents = documentsOf(context.sourceCode, value.object, node);
      if (!documents || hasExplicitDependency(context.sourceCode, node, documents)) return;
      context.report({
        node: name.value,
        messageId: 'useRef',
        suggest: [
          {
            messageId: 'suggest',
            fix: (fixer) =>
              fixer.replaceText(name.value, `${objectText(context.sourceCode, value.object)}.ref`),
          },
        ],
      });
    },
  }),
);
