import globals from '../animation-tools/node_modules/globals/index.js';
import js from '../animation-tools/node_modules/@eslint/js/src/index.js';

export default [
    {
        files: ['**/*.js', '**/*.txt'],
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'script',
            globals: {
                ...globals.browser,
                GM_getValue: 'readonly',
                GM_setValue: 'readonly',
                GM_xmlhttpRequest: 'readonly',
                GM_getResourceURL: 'readonly',
                unsafeWindow: 'readonly',
                module: 'readonly',
                exports: 'writable',
                define: 'readonly'
            }
        },
        linterOptions: { reportUnusedDisableDirectives: 'off' },
        rules: {
            ...js.configs.recommended.rules,
            'no-unused-vars': 'off',
            'no-empty': 'off',
            'no-useless-escape': 'off',
            'no-prototype-builtins': 'off',
            'no-control-regex': 'off',
            'no-misleading-character-class': 'off',
            'no-fallthrough': 'off',
            'no-cond-assign': 'off',
            'no-case-declarations': 'off',
            'no-inner-declarations': 'off',
            'no-sparse-arrays': 'off',
            'no-func-assign': 'error',
            'no-redeclare': 'error',
            'no-shadow-restricted-names': 'off',
            'no-self-assign': 'error',
            'no-unsafe-optional-chaining': 'error',
            'no-undef': 'error',
            'no-use-before-define': ['error', { functions: false, classes: true, variables: false }]
        }
    }
];
