import rule from '../src/rules/document-update-method.js';
import { ruleTester, SSM } from './rule-tester.js';

const suggested = (output: string) => [{ messageId: 'suggest', output }];

ruleTester.run('document-update-method', rule, {
  valid: [
    `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', content, updateMethod: 'NewVersion' });`,
    // Without a name CloudFormation can replace the document.
    `${SSM} new ssm.CfnDocument(this, 'D', { content });`,
    `${SSM} new ssm.CfnDocument(this, 'D', { name: undefined, content });`,
    `${SSM} const name = undefined; new ssm.CfnDocument(this, 'D', { name, content });`,
    `${SSM} new ssm.CfnDocument(this, 'D', { name: undefined as string | undefined, content });`,
    // Changed after the object is written.
    `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', updateMethod: 'Replace', ...{ updateMethod: 'NewVersion' } });`,
    `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', updateMethod: 'Replace', [key]: 'NewVersion' });`,
    ...[
      "props.updateMethod = 'NewVersion';",
      "(props as any).updateMethod = 'NewVersion';",
      "Object.assign(props, { updateMethod: 'NewVersion' });",
      'delete props.name;',
    ].map(
      (change) =>
        `${SSM} const props = { name: 'x', updateMethod: 'Replace' }; ${change} new ssm.CfnDocument(this, 'D', props);`,
    ),
    `${SSM} const doc = new ssm.CfnDocument(this, 'D', { name: 'x' }); doc.updateMethod = 'NewVersion';`,
    `${SSM} const doc = new ssm.CfnDocument(this, 'D', { name: 'x' }); doc.addPropertyOverride('UpdateMethod', 'NewVersion');`,
    `${SSM} class S { constructor() { this.doc = new ssm.CfnDocument(this, 'D', { name: 'x' }); this.doc.updateMethod = 'NewVersion'; } }`,
    // The value is not visible here.
    `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', content, ...common });`,
    `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', content, updateMethod: props.method });`,
    `${SSM} function f(props) { new ssm.CfnDocument(this, 'D', props); }`,
    `${SSM} let props = { name: 'x' }; props = other; new ssm.CfnDocument(this, 'D', props);`,
    // Another class with the same name.
    "import { CfnDocument } from './own'; new CfnDocument(this, 'D', { name: 'x' });",
    "import * as docdb from 'aws-cdk-lib/aws-docdb'; new docdb.CfnDocument(this, 'D', { name: 'x' });",
  ],
  invalid: [
    {
      code: `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', content });`,
      errors: [
        {
          messageId: 'missing',
          suggestions: suggested(
            `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', updateMethod: 'NewVersion', content });`,
          ),
        },
      ],
    },
    {
      code: `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', updateMethod: 'Replace' });`,
      errors: [
        {
          messageId: 'replace',
          suggestions: suggested(
            `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', updateMethod: 'NewVersion' });`,
          ),
        },
      ],
    },
    {
      code: `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', updateMethod: undefined });`,
      errors: [
        {
          messageId: 'missing',
          suggestions: suggested(
            `${SSM} new ssm.CfnDocument(this, 'D', { name: 'x', updateMethod: 'NewVersion' });`,
          ),
        },
      ],
    },
    // Every way to import the class, and props in a const.
    ...[
      "import { CfnDocument } from 'aws-cdk-lib/aws-ssm'; new CfnDocument(this, 'D', { name: 'x' });",
      "import { CfnDocument as Doc } from 'aws-cdk-lib/aws-ssm'; new Doc(this, 'D', { name: 'x' });",
      "import { aws_ssm as ssm } from 'aws-cdk-lib'; new ssm.CfnDocument(this, 'D', { name: 'x' });",
      "import * as cdk from 'aws-cdk-lib'; new cdk.aws_ssm.CfnDocument(this, 'D', { name: 'x' });",
      `${SSM} const props = { name: 'x' }; new ssm.CfnDocument(this, 'D', props);`,
      `${SSM} const props = { name: 'x' } as const; new ssm.CfnDocument(this, 'D', props);`,
      `${SSM} new ssm.CfnDocument(this, 'D', { 'name': 'x' });`,
      `${SSM} const props = { name: 'x' }; log(props.name); new ssm.CfnDocument(this, 'D', props);`,
      `${SSM} const doc = new ssm.CfnDocument(this, 'D', { name: 'x' }); doc.addPropertyOverride('Tags', []);`,
    ].map((code) => ({
      code,
      errors: [
        {
          messageId: 'missing',
          suggestions: suggested(code.replace(/'x'/, "'x', updateMethod: 'NewVersion'")),
        },
      ],
    })),
  ],
});
