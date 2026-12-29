import type { Rule, SourceCode } from 'eslint';
import {
  findProperty,
  isCdkClass,
  isUndefined,
  memberName,
  membersOfStored,
  objectArgument,
  resolve,
} from '../ast.js';
import { createRule } from '../create-rule.js';

/** `document.updateMethod = ...` or `document.addPropertyOverride('UpdateMethod', ...)`. */
function isSetLater(sourceCode: SourceCode, document: Rule.Node): boolean {
  return membersOfStored(sourceCode, document).some((member) => {
    const { parent } = member;
    if (memberName(member) === 'updateMethod') {
      return parent.type === 'AssignmentExpression' && parent.left === member;
    }
    if (memberName(member) !== 'addPropertyOverride' || parent.type !== 'CallExpression') {
      return false;
    }
    const [path] = parent.arguments;
    return path?.type !== 'Literal' || path.value === 'UpdateMethod';
  });
}

export default createRule(
  'document-update-method',
  "Require `updateMethod: 'NewVersion'` on SSM documents that have a custom name",
  {
    hasSuggestions: true,
    messages: {
      missing:
        "This SSM document has a custom name but no `updateMethod: 'NewVersion'`. CloudFormation cannot replace a custom-named resource, so the first deployment succeeds and the next change to the document fails.",
      replace:
        "`updateMethod: 'Replace'` does not work with a custom name. CloudFormation cannot replace a custom-named resource, so the next change to the document fails. Use 'NewVersion'.",
      suggest: "Set `updateMethod: 'NewVersion'`.",
    },
  },
  (context) => ({
    NewExpression(node) {
      if (!isCdkClass(context.sourceCode, node.callee, 'ssm', 'CfnDocument')) return;
      const props = objectArgument(context.sourceCode, node, 2);
      const name = props && findProperty(props, 'name');
      if (!props || !name || name === 'unknown') return;
      if (isUndefined(context.sourceCode, name.value)) return;

      const updateMethod = findProperty(props, 'updateMethod');
      if (updateMethod === 'unknown') return;
      const isMissing = !updateMethod || isUndefined(context.sourceCode, updateMethod.value);
      if (!isMissing) {
        const value = resolve(context.sourceCode, updateMethod.value);
        if (value?.type !== 'Literal' || value.value !== 'Replace') return;
      }
      if (isSetLater(context.sourceCode, node)) return;

      context.report({
        node: updateMethod ?? name,
        messageId: isMissing ? 'missing' : 'replace',
        suggest: [
          {
            messageId: 'suggest',
            fix: (fixer) =>
              updateMethod
                ? fixer.replaceText(updateMethod, "updateMethod: 'NewVersion'")
                : fixer.insertTextAfter(name, ", updateMethod: 'NewVersion'"),
          },
        ],
      });
    },
  }),
);
