import type { ESLint, Linter } from 'eslint';
import associationDocumentRef from './rules/association-document-ref.js';
import documentUpdateMethod from './rules/document-update-method.js';
import startAutomationResources from './rules/start-automation-resources.js';

const rules = {
  'association-document-ref': associationDocumentRef,
  'document-update-method': documentUpdateMethod,
  'start-automation-resources': startAutomationResources,
};

const base = {
  meta: { name: 'eslint-plugin-cdk-ssm', namespace: 'cdk-ssm' },
  rules,
} satisfies ESLint.Plugin;

const recommended: Linter.Config = {
  name: 'cdk-ssm/recommended',
  plugins: { 'cdk-ssm': base },
  rules: {
    'cdk-ssm/association-document-ref': 'error',
    'cdk-ssm/document-update-method': 'error',
    'cdk-ssm/start-automation-resources': 'error',
  },
};

const plugin: typeof base & { configs: { recommended: Linter.Config } } = {
  ...base,
  configs: { recommended },
};

export default plugin;
