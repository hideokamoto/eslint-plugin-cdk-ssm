import type { ESLint, Linter } from 'eslint';
import associationDocumentRef from './rules/association-document-ref.js';
import documentUpdateMethod from './rules/document-update-method.js';
import startAutomationResources from './rules/start-automation-resources.js';

const rules = {
  'association-document-ref': associationDocumentRef,
  'document-update-method': documentUpdateMethod,
  'start-automation-resources': startAutomationResources,
};

const plugin = {
  meta: { name: 'eslint-plugin-cdk-ssm', namespace: 'cdk-ssm' },
  rules,
  configs: {} as { recommended: Linter.Config },
} satisfies ESLint.Plugin;

// The config must hold the exported object itself: ESLint rejects two objects for one namespace.
plugin.configs.recommended = {
  name: 'cdk-ssm/recommended',
  plugins: { 'cdk-ssm': plugin },
  rules: {
    'cdk-ssm/association-document-ref': 'error',
    'cdk-ssm/document-update-method': 'error',
    'cdk-ssm/start-automation-resources': 'error',
  },
};

export default plugin;
