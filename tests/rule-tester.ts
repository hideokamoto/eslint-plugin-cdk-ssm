import * as parser from '@typescript-eslint/parser';
import { RuleTester } from 'eslint';
import { afterAll, describe, it } from 'vitest';

Object.assign(RuleTester, { afterAll, describe, it, itOnly: it.only });

export const ruleTester = new RuleTester({ languageOptions: { parser } });

export const SSM = "import * as ssm from 'aws-cdk-lib/aws-ssm';";
export const IAM = "import * as iam from 'aws-cdk-lib/aws-iam';";
