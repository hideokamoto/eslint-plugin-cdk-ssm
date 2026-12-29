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
 * value cannot be known (parameter, import, destructuring, or a variable, object or
 * array that is changed later).
 */
export function resolve(sourceCode: SourceCode, node: AnyNode): ESTree.Node | undefined {
  let current = unwrap(node);
  const seen = new Set<ESTree.Node>();
  while (current.type === 'Identifier') {
    if (seen.has(current)) return undefined;
    seen.add(current);
    const variable = findVariable(sourceCode, current);
    if (current.name === 'undefined' && !variable?.defs.length) return current;
    const definition = variable?.defs[0];
    if (variable?.defs.length !== 1 || definition?.type !== 'Variable') return undefined;
    const declarator = definition.node as ESTree.VariableDeclarator;
    if (declarator.id.type !== 'Identifier' || !declarator.init) return undefined;
    if (variable.references.some((ref) => ref.isWrite() && !ref.init)) return undefined;
    const next = unwrap(declarator.init);
    if (seen.has(next)) return undefined;
    if (
      (next.type === 'ObjectExpression' || next.type === 'ArrayExpression') &&
      variable.references.some((ref) => isMutation(ref.identifier as Rule.Node))
    ) {
      return undefined;
    }
    current = next;
  }
  return current;
}

export function isUndefined(sourceCode: SourceCode, node: AnyNode): boolean {
  const value = resolve(sourceCode, node);
  return value?.type === 'Identifier' && value.name === 'undefined';
}

const ARRAY_MUTATORS = new Set([
  'copyWithin',
  'fill',
  'pop',
  'push',
  'reverse',
  'shift',
  'sort',
  'splice',
  'unshift',
]);

/** The outermost expression that only wraps the node in TypeScript syntax. */
function wrapped(node: Rule.Node): Rule.Node {
  let current = node;
  while (current.parent && WRAPPERS.has(current.parent.type)) current = current.parent;
  return current;
}

/** Whether a use of an object or array changes its content. */
function isMutation(use: Rule.Node): boolean {
  let target = wrapped(use);
  let { parent } = target;
  if (parent?.type === 'CallExpression' && parent.arguments[0] === target) {
    const { callee } = parent;
    return (
      callee.type === 'MemberExpression' &&
      callee.object.type === 'Identifier' &&
      callee.object.name === 'Object' &&
      ['assign', 'defineProperty', 'defineProperties'].includes(memberName(callee) ?? '')
    );
  }
  let member: ESTree.MemberExpression | undefined;
  while (parent?.type === 'MemberExpression' && parent.object === target) {
    member = parent;
    target = wrapped(parent);
    parent = target.parent;
  }
  if (!member || !parent) return false;
  if (parent.type === 'AssignmentExpression') return parent.left === target;
  if (parent.type === 'UpdateExpression') return true;
  if (parent.type === 'UnaryExpression') return parent.operator === 'delete';
  return (
    parent.type === 'CallExpression' &&
    parent.callee === target &&
    ARRAY_MUTATORS.has(memberName(member) ?? '')
  );
}

/** Every `this.<name>` and class field `<name>` in the class that encloses a node. */
function fieldUses(sourceCode: SourceCode, from: Rule.Node, name: string): Rule.Node[] {
  let owner: Rule.Node | null = from;
  while (owner && owner.type !== 'ClassBody') owner = owner.parent;
  const uses: Rule.Node[] = [];
  const visit = (node: Rule.Node) => {
    if (node.type === 'PropertyDefinition') {
      if (!node.computed && node.key.type === 'Identifier' && node.key.name === name) {
        uses.push(node);
      }
    } else if (node.type === 'MemberExpression' && node.object.type === 'ThisExpression') {
      if (memberName(node) === name) uses.push(node);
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
  return uses;
}

/**
 * The expressions that a variable or a `this.<field>` may hold.
 * `undefined` when any of them cannot be known.
 */
export function possibleValues(
  sourceCode: SourceCode,
  node: AnyNode,
  from: Rule.Node,
): ESTree.Node[] | undefined {
  const target = unwrap(node);
  let sources: AnyNode[] = [target];
  if (target.type === 'MemberExpression' && target.object.type === 'ThisExpression') {
    const name = memberName(target);
    if (!name) return undefined;
    sources = fieldUses(sourceCode, from, name).flatMap((use) => {
      if (use.type === 'PropertyDefinition') return use.value ? [use.value] : [];
      const { parent } = use;
      return parent?.type === 'AssignmentExpression' && parent.left === use ? [parent.right] : [];
    });
    if (sources.length === 0) return undefined;
  }
  const values = sources.map((source) => resolve(sourceCode, source));
  return values.every((value) => value !== undefined) ? values : undefined;
}

/** The `x.member` expressions on the variable or `this.<field>` that stores a new object. */
export function membersOfStored(sourceCode: SourceCode, created: Rule.Node) {
  const { parent } = wrapped(created);
  let uses: Rule.Node[] = [];
  if (parent?.type === 'VariableDeclarator' && parent.id.type === 'Identifier') {
    const variable = findVariable(sourceCode, parent.id);
    uses = (variable?.references ?? []).map((ref) => ref.identifier as Rule.Node);
  } else if (parent?.type === 'PropertyDefinition' && parent.key.type === 'Identifier') {
    uses = fieldUses(sourceCode, created, parent.key.name);
  } else if (
    parent?.type === 'AssignmentExpression' &&
    parent.left.type === 'MemberExpression' &&
    parent.left.object.type === 'ThisExpression'
  ) {
    const name = memberName(parent.left);
    if (name) uses = fieldUses(sourceCode, created, name);
  }
  return uses.flatMap((use) => {
    const object = wrapped(use);
    const member = object.parent;
    return member?.type === 'MemberExpression' && member.object === object ? [member] : [];
  });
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

/**
 * The property that decides the value of `name`. `undefined` when the object does not have it,
 * and `'unknown'` when a spread or a computed key may set it.
 */
export function findProperty(
  object: ESTree.ObjectExpression,
  name: string,
): ESTree.Property | 'unknown' | undefined {
  for (const property of object.properties.toReversed()) {
    if (property.type !== 'Property') return 'unknown';
    const { key } = property;
    if (key.type === 'Literal') {
      if (key.value === name) return property;
    } else if (property.computed) {
      return 'unknown';
    } else if (key.type === 'Identifier' && key.name === name) {
      return property;
    }
  }
  return undefined;
}
