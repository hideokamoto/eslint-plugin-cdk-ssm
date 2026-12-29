# start-automation-resources

Require both `document` and `automation-execution` ARNs for `ssm:StartAutomationExecution`.

When you start an automation by its document name, IAM checks the call against the document and against the execution that it creates. If either ARN is missing, the call fails with `AccessDenied`. An `automation-definition` ARN alone does not cover them.

## Incorrect

```ts
new iam.PolicyStatement({
  actions: ['ssm:StartAutomationExecution'],
  resources: [`arn:aws:ssm:${this.region}:${this.account}:document/MyRunbook`],
});
```

## Correct

```ts
new iam.PolicyStatement({
  actions: ['ssm:StartAutomationExecution'],
  resources: [
    `arn:aws:ssm:${this.region}:${this.account}:document/MyRunbook`,
    `arn:aws:ssm:${this.region}:${this.account}:automation-execution/*`,
  ],
});
```

## Not reported

- A wildcard such as `*` covers the missing ARN.
- One of the resources has a value that is not visible in the file.
- The two ARNs are in separate statements in the same file.
- The statement is not an `ALLOW` statement.

## Reference

- [Actions, resources, and condition keys for AWS Systems Manager](https://docs.aws.amazon.com/service-authorization/latest/reference/list_awssystemsmanager.html)
