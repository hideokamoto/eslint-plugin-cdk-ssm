import rule from '../src/rules/association-document-ref.js';
import { ruleTester, SSM } from './rule-tester.js';

const DOC = `${SSM} const doc = new ssm.CfnDocument(this, 'D', { name: 'x' });`;

ruleTester.run('association-document-ref', rule, {
  valid: [
    `${DOC} new ssm.CfnAssociation(this, 'A', { name: doc.ref });`,
    `${SSM} new ssm.CfnAssociation(this, 'A', { name: 'AWS-RunPatchBaseline' });`,
    // `.name` of something that is not a document in this file.
    `${SSM} new ssm.CfnAssociation(this, 'A', { name: config.name });`,
    `${SSM} function f(doc) { new ssm.CfnAssociation(this, 'A', { name: doc.name }); }`,
    `${SSM} class S { constructor(props) { this.doc = props.doc; new ssm.CfnAssociation(this, 'A', { name: this.doc.name }); } }`,
    // The dependency is explicit.
    `${DOC} const a = new ssm.CfnAssociation(this, 'A', { name: doc.name }); a.addDependency(doc);`,
    `${DOC} const a = new ssm.CfnAssociation(this, 'A', { name: doc.name }); a.node.addDependency(doc);`,
    `${DOC} const a = new ssm.CfnAssociation(this, 'A', { name: doc.name }); a.addDependency(getDocument());`,
    `${SSM} class S { constructor() { this.doc = new ssm.CfnDocument(this, 'D', {}); this.a = new ssm.CfnAssociation(this, 'A', { name: this.doc.name! }); this.a.addDependency(this.doc); } }`,
    // The name may be overwritten.
    `${DOC} new ssm.CfnAssociation(this, 'A', { name: doc.name, ...other });`,
    `${DOC} const props = { name: doc.name }; props.name = doc.ref; new ssm.CfnAssociation(this, 'A', props);`,
    // `this` of a nested class is another object.
    `${SSM} class S { constructor() { class T { constructor() { this.doc = new ssm.CfnDocument(this, 'D', {}); } } new ssm.CfnAssociation(this, 'A', { name: this.doc.name }); } }`,
  ],
  invalid: [
    `${DOC} new ssm.CfnAssociation(this, 'A', { name: doc.name });`,
    `${DOC} new ssm.CfnAssociation(this, 'A', { name: doc.name! });`,
    `${DOC} new ssm.CfnAssociation(this, 'A', { name: doc.name as string });`,
    `${DOC} const a = new ssm.CfnAssociation(this, 'A', { name: doc.name }); a.addPropertyOverride('X', 1);`,
    `${DOC} const other = new ssm.CfnDocument(this, 'O', {}); const a = new ssm.CfnAssociation(this, 'A', { name: doc.name }); a.addDependency(other);`,
    `${DOC} new ssm.CfnAssociation(this, 'A', { ...common, name: doc.name });`,
    `${DOC} new ssm.CfnAssociation(this, 'A', { name: (doc as ssm.CfnDocument).name });`,
    `${SSM} class S { constructor() { this.doc = new ssm.CfnDocument(this, 'D', {}); new ssm.CfnAssociation(this, 'A', { name: this.doc.name! }); } }`,
    `${SSM} class S { doc = new ssm.CfnDocument(this, 'D', {}); m() { new ssm.CfnAssociation(this, 'A', { name: this.doc.name }); } }`,
    "import { CfnAssociation, CfnDocument } from 'aws-cdk-lib/aws-ssm'; const doc = new CfnDocument(this, 'D', {}); new CfnAssociation(this, 'A', { name: doc.name });",
  ].map((code) => ({
    code,
    errors: [
      {
        messageId: 'useRef',
        suggestions: [
          {
            messageId: 'suggest',
            output: code.replace(/(doc|\))\.name(!| as string)?/, '$1.ref'),
          },
        ],
      },
    ],
  })),
});
