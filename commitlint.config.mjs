// Keep the types in sync with docs/engineering/commits.md.
const types = ['feat', 'fix', 'refactor', 'test', 'docs', 'ci', 'chore', 'build', 'revert'];

export default {
  defaultIgnores: false,
  parserPreset: {
    parserOpts: {
      headerPattern: /^([a-z][a-z0-9-]*)(?:\(([^\s()]+)\))?!?: (\S.*)$/,
      headerCorrespondence: ['type', 'scope', 'subject'],
    },
  },
  rules: {
    'type-empty': [2, 'never'],
    'type-enum': [2, 'always', types],
    'subject-empty': [2, 'never'],
  },
};
