# eslint-plugin-cdk-ssm

ESLint rules that catch AWS Systems Manager (SSM) mistakes in AWS CDK code.

Each rule comes from a deployment or a run that failed in a real project. They all pass `cdk synth`, so you normally find them only after you deploy.

| Rule                                                                     | What it catches                                                       | Suggestion |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------- | ---------- |
| [`document-update-method`](docs/rules/document-update-method.md)         | A named `CfnDocument` that CloudFormation cannot update               | Yes        |
| [`association-document-ref`](docs/rules/association-document-ref.md)     | A `CfnAssociation` that may be created before its document            | Yes        |
| [`start-automation-resources`](docs/rules/start-automation-resources.md) | An IAM statement that is missing an ARN needed to start an automation | No         |

## Usage

Requires ESLint 9.10 or later with a flat config, and a parser that reads TypeScript.

```sh
npm install --save-dev eslint eslint-plugin-cdk-ssm @typescript-eslint/parser typescript
```

```js
// eslint.config.mjs
import tsParser from '@typescript-eslint/parser';
import cdkSsm from 'eslint-plugin-cdk-ssm';

export default [
  {
    files: ['lib/**/*.ts', 'bin/**/*.ts'],
    languageOptions: { parser: tsParser },
    ...cdkSsm.configs.recommended,
  },
];
```

`recommended` turns on all three rules as errors. Type information is not needed.

## What the rules do not see

The rules read one file at a time. They follow imports from `aws-cdk-lib` and `const` values in the same file. When a value comes from somewhere else, such as a function argument or another file, they report nothing. The same goes for an object that a spread or a later assignment may change.

## Related tools

This plugin covers only the three mistakes above. These tools check much more, and work well next to it:

- [cfn-lint](https://github.com/aws-cloudformation/cfn-lint) checks the synthesized template.
- [cdk-preflight](https://github.com/badmintoncryer/cdk-preflight) checks for deployment failures at synth time.
- [eslint-plugin-awscdk](https://www.npmjs.com/package/eslint-plugin-awscdk) covers general CDK coding practices.

## Maintenance

This is a small personal project. New rules, support and response times are not promised.

## License

MIT
