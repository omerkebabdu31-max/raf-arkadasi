import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', 'server.ts'],
  },
  ...(Array.isArray(firebaseRulesPlugin.configs['flat/recommended'])
    ? firebaseRulesPlugin.configs['flat/recommended']
    : [firebaseRulesPlugin.configs['flat/recommended']]),
];
