import { findProperty, hasUnknownProperties, isCdkClass, objectArgument, resolve } from '../ast.js';
import { createRule } from '../create-rule.js';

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
      if (!props || !name) return;
      if (name.value.type === 'Identifier' && name.value.name === 'undefined') return;

      const updateMethod = findProperty(props, 'updateMethod');
      if (!updateMethod) {
        if (hasUnknownProperties(props)) return;
        context.report({
          node: name,
          messageId: 'missing',
          suggest: [
            {
              messageId: 'suggest',
              fix: (fixer) => fixer.insertTextAfter(name, ", updateMethod: 'NewVersion'"),
            },
          ],
        });
        return;
      }
      const value = resolve(context.sourceCode, updateMethod.value);
      if (value?.type === 'Literal' && value.value === 'Replace') {
        context.report({
          node: updateMethod,
          messageId: 'replace',
          suggest: [
            {
              messageId: 'suggest',
              fix: (fixer) => fixer.replaceText(updateMethod, "updateMethod: 'NewVersion'"),
            },
          ],
        });
      }
    },
  }),
);
