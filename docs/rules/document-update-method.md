# document-update-method

Require `updateMethod: 'NewVersion'` on SSM documents that have a custom name.

`updateMethod` defaults to `Replace`. CloudFormation cannot replace a resource that has a custom name, so the first deployment succeeds and the next change to the document fails.

## Incorrect

```ts
new ssm.CfnDocument(this, 'Doc', {
  name: 'my-document',
  documentType: 'Command',
  content,
});
```

## Correct

```ts
new ssm.CfnDocument(this, 'Doc', {
  name: 'my-document',
  documentType: 'Command',
  updateMethod: 'NewVersion',
  content,
});

// Without a name, CloudFormation can replace the document.
new ssm.CfnDocument(this, 'Doc', { documentType: 'Command', content });
```

## Not reported

- `updateMethod` has a value that is not visible in the file.
- `updateMethod` is set after the document is created, such as `doc.updateMethod = 'NewVersion'`.
- The properties include a spread (`...props`) and no `updateMethod`.

## Reference

- [AWS::SSM::Document](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-ssm-document.html)
