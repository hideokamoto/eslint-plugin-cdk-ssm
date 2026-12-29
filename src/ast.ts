import type { Rule, Scope, SourceCode } from 'eslint';
import type * as ESTree from 'estree';

/** ESTree node, or a TypeScript-only node that `@typescript-eslint/parser` adds. */
export type AnyNode = ESTree.Node | Rule.Node | TypeScriptWrapper;

interface TypeScriptWrapper {
  type: 'TSAsExpression' | 'TSNonNullExpression' | 'TSSatisfiesExpression' | 'TSTypeAssertion';
  expression: AnyNode;
}

const WRAPPERS = new Set([
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'ChainExpression',
]);

/** Strip `!`, `as T`, `satisfies T` and optional-chain wrappers. */
export function unwrap(node: AnyNode): ESTree.Node {
  let current: AnyNode = node;
  while (WRAPPERS.has(current.type)) {
    current = (current as TypeScriptWrapper).expression;
  }
  return current as ESTree.Node;
}

export function findVariable(sourceCode: SourceCode, node: ESTree.Identifier) {
  let scope: Scope.Scope | null = sourceCode.getScope(node);
  while (scope) {
    const variable = scope.set.get(node.name);
    if (variable) return variable;
    scope = scope.upper;
  }
  return undefined;
}

/**
 * Follow an identifier to the expression it was initialized with.
 * Returns the node itself when it is not an identifier, and `undefined` when the
 * value cannot be known (parameter, import, reassigned variable, destructuring).
 */
export function resolve(sourceCode: SourceCode, node: AnyNode): ESTree.Node | undefined {
  let current = unwrap(node);
  const seen = new Set<ESTree.Node>();
  while (current.type === 'Identifier') {
    if (seen.has(current)) return undefined;
    seen.add(current);
    const variable = findVariable(sourceCode, current);
    const definition = variable?.defs[0];
    if (variable?.defs.length !== 1 || definition?.type !== 'Variable') return undefined;
    const declarator = definition.node as ESTree.VariableDeclarator;
    if (declarator.id.type !== 'Identifier' || !declarator.init) return undefined;
    if (variable.references.some((ref) => ref.isWrite() && !ref.init)) return undefined;
    const next = unwrap(declarator.init);
    if (seen.has(next)) return undefined;
    current = next;
  }
  return current;
}

export function memberName(node: ESTree.MemberExpression): string | undefined {
  if (!node.computed && node.property.type === 'Identifier') return node.property.name;
  if (node.property.type === 'Literal' && typeof node.property.value === 'string') {
    return node.property.value;
  }
  return undefined;
}

type CdkModule = 'ssm' | 'iam';

/** Whether an expression is the namespace of an `aws-cdk-lib` service module. */
function isModuleNamespace(sourceCode: SourceCode, node: AnyNode, module: CdkModule): boolean {
  const target = unwrap(node);
  if (target.type === 'MemberExpression') {
    // import * as cdk from 'aws-cdk-lib'; cdk.aws_ssm
    if (memberName(target) !== `aws_${module}` || target.object.type !== 'Identifier') return false;
    const source = importOf(sourceCode, target.object);
    return source?.from === 'aws-cdk-lib' && source.name === '*';
  }
  if (target.type !== 'Identifier') return false;
  const source = importOf(sourceCode, target);
  if (!source) return false;
  return (
    // import * as ssm from 'aws-cdk-lib/aws-ssm'
    (source.from === `aws-cdk-lib/aws-${module}` && source.name === '*') ||
    // import { aws_ssm as ssm } from 'aws-cdk-lib'
    (source.from === 'aws-cdk-lib' && source.name === `aws_${module}`)
  );
}

function importOf(sourceCode: SourceCode, node: ESTree.Identifier) {
  const definition = findVariable(sourceCode, node)?.defs[0];
  if (definition?.type !== 'ImportBinding') return undefined;
  const from = (definition.parent as ESTree.ImportDeclaration).source.value;
  const specifier = definition.node as
    | ESTree.ImportSpecifier
    | ESTree.ImportNamespaceSpecifier
    | ESTree.ImportDefaultSpecifier;
  if (specifier.type !== 'ImportSpecifier') return { from, name: '*' };
  const { imported } = specifier;
  return { from, name: imported.type === 'Identifier' ? imported.name : String(imported.value) };
}

/** Whether `callee` is the given class of `aws-cdk-lib/aws-<module>`, however it was imported. */
export function isCdkClass(
  sourceCode: SourceCode,
  callee: AnyNode,
  module: CdkModule,
  className: string,
): boolean {
  const target = unwrap(callee);
  if (target.type === 'MemberExpression') {
    return memberName(target) === className && isModuleNamespace(sourceCode, target.object, module);
  }
  if (target.type !== 'Identifier') return false;
  const source = importOf(sourceCode, target);
  return source?.from === `aws-cdk-lib/aws-${module}` && source.name === className;
}

/** The object literal passed as an argument, following a `const` when there is one. */
export function objectArgument(
  sourceCode: SourceCode,
  call: ESTree.NewExpression,
  index: number,
): ESTree.ObjectExpression | undefined {
  // A spread before the argument makes its position unknown.
  if (call.arguments.slice(0, index + 1).some((arg) => arg.type === 'SpreadElement')) {
    return undefined;
  }
  const argument = call.arguments[index];
  const resolved = argument && resolve(sourceCode, argument);
  return resolved?.type === 'ObjectExpression' ? resolved : undefined;
}

export function findProperty(
  object: ESTree.ObjectExpression,
  name: string,
): ESTree.Property | undefined {
  return object.properties.findLast((property): property is ESTree.Property => {
    if (property.type !== 'Property') return false;
    const { key } = property;
    if (key.type === 'Identifier') return !property.computed && key.name === name;
    return key.type === 'Literal' && key.value === name;
  });
}

/** Whether the object may hold properties that are not visible in its source. */
export function hasUnknownProperties(object: ESTree.ObjectExpression): boolean {
  return object.properties.some(
    (property) =>
      property.type !== 'Property' || (property.computed && property.key.type !== 'Literal'),
  );
}
