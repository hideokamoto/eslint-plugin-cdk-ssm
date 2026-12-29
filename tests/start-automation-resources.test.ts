import rule from '../src/rules/start-automation-resources.js';
import { IAM, ruleTester } from './rule-tester.js';

const DOCUMENT = `\`arn:aws:ssm:\${this.region}:\${this.account}:document/Run\``;
const EXECUTION = `\`arn:\${Aws.PARTITION}:ssm:\${this.region}:\${this.account}:automation-execution/*\``;
const DEFINITION = `\`arn:aws:ssm:\${this.region}:\${this.account}:automation-definition/Run:*\``;

const statement = (resources: string, extra = '') =>
  `new iam.PolicyStatement({ ${extra} actions: ['ssm:StartAutomationExecution'], resources: ${resources} });`;

const HAS_DOCUMENT = '`arn:aws:ssm:<region>:<account>:document/...`';
const HAS_EXECUTION = '`arn:aws:ssm:<region>:<account>:automation-execution/...`';

ruleTester.run('start-automation-resources', rule, {
  valid: [
    `${IAM} ${statement(`[${DOCUMENT}, ${EXECUTION}]`)}`,
    `${IAM} ${statement("['*']")}`,
    `${IAM} ${statement("['arn:aws:ssm:*']")}`,
    `${IAM} ${statement("['arn:aws:ssm:us-east-1:123456789012:*']")}`,
    // Split across two statements.
    `${IAM} ${statement(`[${DOCUMENT}]`)} ${statement(`[${EXECUTION}]`)}`,
    // Not an allow statement, or not known to be one.
    `${IAM} ${statement(`[${DOCUMENT}]`, 'effect: iam.Effect.DENY,')}`,
    `${IAM} ${statement(`[${DOCUMENT}]`, 'effect: props.effect,')}`,
    // A resource whose value is not visible.
    `${IAM} ${statement(`[${DOCUMENT}, executionArn]`)}`,
    `${IAM} ${statement('arns')}`,
    `${IAM} ${statement(`[${DOCUMENT}, ...arns]`)}`,
    `${IAM} ${statement(`[${DOCUMENT}, \`arn:aws:ssm:\${r}:\${a}:\${resource}\`]`)}`,
    `${IAM} const arns = [${DOCUMENT}]; arns.push(${EXECUTION}); ${statement('arns')}`,
    `${IAM} new iam.PolicyStatement({ actions: ['ssm:StartAutomationExecution'], resources: [${DOCUMENT}], ...{ effect: iam.Effect.DENY } });`,
    `${IAM} new iam.PolicyStatement({ actions: ['ssm:StartAutomationExecution'], resources: [${DOCUMENT}], ...{ resources: arns } });`,
    // An array that contains itself.
    `${IAM} const actions = ['ssm:StartAutomationExecution', ...actions]; new iam.PolicyStatement({ actions, resources: ['*'] });`,
    `${IAM} const arns = [${DOCUMENT}, ...arns]; ${statement('arns')}`,
    // Another action, or not an IAM policy statement.
    `${IAM} new iam.PolicyStatement({ actions: ['ssm:SendCommand'], resources: [${DOCUMENT}] });`,
    `const o = { actions: ['ssm:StartAutomationExecution'], resources: [${DOCUMENT}] };`,
  ],
  invalid: [
    {
      code: `${IAM} ${statement(`[${DOCUMENT}]`)}`,
      errors: [{ messageId: 'missing', data: { missing: HAS_EXECUTION } }],
    },
    {
      code: `${IAM} ${statement(`[${DEFINITION}, ${EXECUTION}]`, 'effect: iam.Effect.ALLOW,')}`,
      errors: [{ messageId: 'missing', data: { missing: HAS_DOCUMENT } }],
    },
    {
      code: `${IAM} ${statement(`[${DEFINITION}]`)}`,
      errors: [{ messageId: 'missing', data: { missing: `${HAS_DOCUMENT} and ${HAS_EXECUTION}` } }],
    },
    {
      code: `${IAM} const arns = [${DOCUMENT}]; const actions = ['ssm:StartAutomationExecution', ...more]; new iam.PolicyStatement({ actions, resources: arns });`,
      errors: [{ messageId: 'missing', data: { missing: HAS_EXECUTION } }],
    },
    {
      code: `import { PolicyStatement } from 'aws-cdk-lib/aws-iam'; new PolicyStatement({ actions: ['ssm:StartAutomationExecution'], resources: [${DOCUMENT}] });`,
      errors: [{ messageId: 'missing', data: { missing: HAS_EXECUTION } }],
    },
  ],
});
