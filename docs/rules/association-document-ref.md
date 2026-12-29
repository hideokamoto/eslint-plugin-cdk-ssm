# association-document-ref

Require `document.ref` instead of `document.name` in SSM associations.

`document.name` is the plain string that you passed in. The template then has no link between the two resources, so CloudFormation may create the association before the document exists and fail. `document.ref` returns the same name and also creates the dependency.

## Incorrect

```ts
const doc = new ssm.CfnDocument(this, 'Doc', {
  name: 'my-document',
  updateMethod: 'NewVersion',
  content,
});
new ssm.CfnAssociation(this, 'Assoc', { name: doc.name! });
```

## Correct

```ts
const doc = new ssm.CfnDocument(this, 'Doc', {
  name: 'my-document',
  updateMethod: 'NewVersion',
  content,
});
new ssm.CfnAssociation(this, 'Assoc', { name: doc.ref });

// An explicit dependency also keeps the order.
const assoc = new ssm.CfnAssociation(this, 'Assoc', { name: doc.name! });
assoc.addDependency(doc);
```

## Not reported

- The `.name` belongs to something that is not a `CfnDocument` created in the same file, such as `config.name`.
- The name is written as a string. The document may be one that AWS or another stack owns.

## Reference

- [AWS::SSM::Association](https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-ssm-association.html)
