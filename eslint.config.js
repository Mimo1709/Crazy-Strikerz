import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'desktop/release/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['client/**/*.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['*.js', '*.ts', 'desktop/**/*.{ts,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    // La logique de jeu doit rester pure : elle tourne aussi sur le serveur.
    files: ['shared/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['three', 'three/*'], message: 'shared/ ne doit pas dépendre du rendu.' },
            {
              group: ['@crazy-strikerz/client', '@crazy-strikerz/server', 'colyseus*'],
              message: 'shared/ ne dépend de rien.',
            },
          ],
        },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'performance', 'requestAnimationFrame'],
    },
  },
);
