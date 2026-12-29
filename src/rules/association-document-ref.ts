import type { Rule, SourceCode } from 'eslint';
import type * as ESTree from 'estree';
import {
  type AnyNode,
  findProperty,
  findVariable,
  isCdkClass,
  memberName,
  objectArgument,
  resolve,
  unwrap,
} from '../ast.js';
import { createRule } from '../create-rule.js';

function isDocument(sourceCode: SourceCode, node: ESTree.Node | null | undefined): boolean {
  const resolved = node && resolve(sourceCode, node);
  return (
    resolved?.type === 'NewExpression' &&
    isCdkClass(sourceCode, resolved.callee, 'ssm', 'CfnDocument')
  );
}

/** Every value that the enclosing class assigns to `this.<name>`. */
function valuesOfThisProperty(sourceCode: SourceCode, from: Rule.Node, name: string) {
  let owner: Rule.Node | null = from;
  while (owner && owner.type !== 'ClassBody') owner = owner.parent;
  const values: ESTree.Node[] = [];
  const visit = (node: ESTree.Node) => {
    if (
      node.type === 'PropertyDefinition' &&
      owner?.type === 'ClassBody' &&
      owner.body.includes(node)
    ) {
      if (node.key.type === 'Identifier' && node.key.name === name && node.value) {
        values.push(node.value);
      }
    }
    if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') {
      if (node.left.object.type === 'ThisExpression' && memberName(node.left) === name) {
        values.push(node.right);
      }
    }
    for (const key of sourceCode.visitorKeys[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      for (const item of Array.isArray(child) ? child : [child]) {
        // A nested class has its own `this`.
        if (item && item.type !== 'ClassBody') visit(item);
      }
    }
  };
  if (owner) visit(owner);
  return values;
}

function isDocumentReference(sourceCode: SourceCode, node: AnyNode, from: Rule.Node): boolean {
  const target = unwrap(node);
  if (target.type === 'MemberExpression' && target.object.type === 'ThisExpression') {
    const name = memberName(target);
    if (!name) return false;
    const values = valuesOfThisProperty(sourceCode, from, name);
    return values.length > 0 && values.every((value) => isDocument(sourceCode, value));
  }
  return isDocument(sourceCode, target);
}

/** `association.addDependency(...)` or `association.node.addDependency(...)` keeps the order. */
function hasExplicitDependency(sourceCode: SourceCode, association: Rule.Node): boolean {
  const { parent } = association;
  if (parent?.type !== 'VariableDeclarator') return false;
  const { id } = parent as ESTree.VariableDeclarator;
  const variable = id.type === 'Identifier' ? findVariable(sourceCode, id) : undefined;
  return (variable?.references ?? []).some(({ identifier }) => {
    let member = (identifier as Rule.Node).parent;
    if (member?.type === 'MemberExpression' && memberName(member) === 'node') {
      member = member.parent;
    }
    return (
      member?.type === 'MemberExpression' &&
      ['addDependency', 'addDependsOn'].includes(memberName(member) ?? '') &&
      member.parent?.type === 'CallExpression'
    );
  });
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
      if (!name) return;
      const value = unwrap(name.value);
      if (value.type !== 'MemberExpression' || memberName(value) !== 'name') return;
      if (!isDocumentReference(context.sourceCode, value.object, node)) return;
      if (hasExplicitDependency(context.sourceCode, node)) return;
      context.report({
        node: name.value,
        messageId: 'useRef',
        suggest: [
          {
            messageId: 'suggest',
            fix: (fixer) =>
              fixer.replaceText(name.value, `${context.sourceCode.getText(value.object)}.ref`),
          },
        ],
      });
    },
  }),
);
