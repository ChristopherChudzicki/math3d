import js from "@eslint/js";
import eslintReact from "@eslint-react/eslint-plugin";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import importX from "eslint-plugin-import-x";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import testingLibrary from "eslint-plugin-testing-library";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

const TS_FILES = ["**/*.ts", "**/*.tsx"];

export default defineConfig(
  {
    ignores: [
      "**/generated/",
      "**/generated-v1/",
      "**/generated-allauth/",
      "**/*.css.d.ts",
    ],
  },
  // Every file, so a package's own config can set these plugins' rules without
  // repeating TS_FILES.
  {
    plugins: {
      import: importX,
      "jsx-a11y": jsxA11y,
      "react-hooks": reactHooks,
    },
  },
  {
    files: TS_FILES,
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      eslintReact.configs["recommended-type-checked"],
    ],
    languageOptions: {
      // Each file is typed by the nearest tsconfig.json that includes it.
      parserOptions: { projectService: true },
    },
    settings: {
      // import-x reads only .js files by default, so no-cycle would find nothing.
      "import-x/extensions": [".ts", ".tsx"],
      "import-x/resolver-next": [
        createTypeScriptImportResolver({
          // No "types" condition: all @iconify-icons/lucide icons share one
          // types file, so import/no-duplicates would report two icons as one
          // module.
          conditionNames: ["import", "require", "node", "default"],
        }),
      ],
    },
    rules: {
      ...jsxA11y.flatConfigs.strict.rules,

      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          varsIgnorePattern: "^_",
          argsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      "no-param-reassign": [
        "error",
        { props: true, ignorePropertyModificationsFor: ["state"] },
      ],
      "no-console": "error",
      "no-eval": "error",
      // TypeScript accepts these browser globals where a declaration is missing.
      "no-restricted-globals": [
        "error",
        "name",
        "event",
        "status",
        "length",
        "origin",
        "parent",
        "top",
        "find",
        "open",
        "close",
        "focus",
        "blur",
        "scroll",
        "stop",
        "print",
        "history",
        "location",
        "confirm",
      ],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "array-callback-return": "error",
      "no-promise-executor-return": "error",
      "no-self-compare": "error",
      "no-template-curly-in-string": "error",
      "no-unreachable-loop": "error",
      "@typescript-eslint/no-shadow": "error",
      // The default order compares numbers as text: 10 before 9.
      "@typescript-eslint/require-array-sort-compare": [
        "error",
        { ignoreStringArrays: true },
      ],
      // `import { type A } from "x"` still loads "x" where Node runs the source;
      // `import type { A }` doesn't.
      "@typescript-eslint/no-import-type-side-effects": "error",
      // A switch on a union handles every member or has a default.
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "FunctionDeclaration[id.name=/^[A-Z]/]",
          message: "Write components as arrow functions.",
        },
      ],

      // Node resolves a relative import only with its extension; the packages
      // it runs directly turn this around in their own configs.
      "import/extensions": [
        "error",
        "ignorePackages",
        { ts: "never", tsx: "never" },
      ],
      "import/no-cycle": "error",
      "import/no-duplicates": "error",
      "import/no-relative-packages": "error",
      "import/order": [
        "error",
        { groups: [["builtin", "external", "internal"]] },
      ],
      "import/no-extraneous-dependencies": [
        "error",
        {
          devDependencies: [
            "**/__tests__/**/*.ts",
            "**/vite-plugins/**",
            "**/scripts/**",
            "**/*.spec.ts",
            "**/*.spec.tsx",
            "**/*.bench.ts",
            "**/playwright.config.ts",
            "**/env.schema.ts",
            "**/vite.config.ts",
            "**/vitest.config.ts",
            "**/vitest.*.config.ts",
            "**/*.stories.tsx",
            "**/.storybook/**",
            "**/src/setupTests.ts",
            "**/src/test_util/**/*.ts",
            "**/src/test_util/**/*.tsx",
          ],
          // Workspace packages are consumed as TS source, so a type-only import
          // is as load-bearing for a consumer's build as a value import.
          includeTypes: true,
        },
      ],

      // Focus and blur bubble up from children, so listening for them doesn't
      // make an element interactive.
      "jsx-a11y/no-static-element-interactions": [
        "error",
        {
          handlers: [
            "onClick",
            "onMouseDown",
            "onMouseUp",
            "onKeyPress",
            "onKeyDown",
            "onKeyUp",
          ],
        },
      ],
      "jsx-a11y/no-aria-hidden-on-focusable": "error",
      // The strict preset has options for this rule but leaves it off.
      "jsx-a11y/control-has-associated-label": [
        "error",
        {
          ...jsxA11y.flatConfigs.strict.rules[
            "jsx-a11y/control-has-associated-label"
          ][1],
          labelAttributes: ["label"],
          depth: 5,
        },
      ],

      // A button without a type submits the form it is in.
      "@eslint-react/dom-no-missing-button-type": "error",
      "@eslint-react/no-unstable-context-value": "error",
      "@eslint-react/no-duplicate-key": "error",
      "@eslint-react/use-state": ["error", { enforceSetterName: false }],
      // React's own versions of these two; @eslint-react has copies.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "@eslint-react/rules-of-hooks": "off",
      "@eslint-react/exhaustive-deps": "off",

      // An event handler may be async: its rejection still reaches Sentry.
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],
      // Module augmentation (`interface Matchers extends Custom {}`).
      "@typescript-eslint/no-empty-object-type": [
        "error",
        { allowInterfaces: "with-single-extends" },
      ],

      // `() => doThing()` is fine; using a void result as a value is not.
      "@typescript-eslint/no-confusing-void-expression": [
        "error",
        { ignoreArrowShorthand: true, ignoreVoidReturningFunctions: true },
      ],

      // A value that may be undefined prints as "undefined", in a URL say.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowNumber: true,
          allowBoolean: true,
          allowNever: true,
          // These default to true.
          allowNullish: false,
          allowAny: false,
          allowRegExp: false,
        },
      ],

      // Off: satisfying these makes the code worse.
      // Index lookups are typed as always present, so it reports the guards on
      // them.
      "@typescript-eslint/no-unnecessary-condition": "off",
      // `Promise.withResolvers<void>()`; `<undefined>` needs `resolve(undefined)`.
      "@typescript-eslint/no-invalid-void-type": "off",
      // Deleting items by ID from Immer state.
      "@typescript-eslint/no-dynamic-delete": "off",

      // Off: in this codebase these report correct code.
      // Math.js functions, and methods passed to `expect`.
      "@typescript-eslint/unbound-method": "off",
      // Types that check two lists agree have redundant members while they do.
      // Autofix would delete the check (`WorkerRouteMismatch` in the app).
      "@typescript-eslint/no-duplicate-type-constituents": "off",
      "@typescript-eslint/no-redundant-type-constituents": "off",
      // Functions that are async to fit an interface, mostly in tests.
      "@typescript-eslint/require-await": "off",
      // A component looked up in a module-level map by a function.
      // no-nested-component-definitions catches one defined in a render.
      "@eslint-react/static-components": "off",
      // Reading an outside store's current value on subscribing to it, and
      // announcing a change to screen readers.
      "@eslint-react/set-state-in-effect": "off",
      // Naming, and React 19 spellings of APIs that still work.
      "@eslint-react/naming-convention-context-name": "off",
      "@eslint-react/naming-convention-id-name": "off",
      "@eslint-react/naming-convention-ref-name": "off",
      "@eslint-react/no-context-provider": "off",
      "@eslint-react/no-use-context": "off",
    },
  },
  {
    // `any` from matchers, parsed JSON and lines under @ts-expect-error, and
    // optional values in expected text: a wrong one fails the test.
    files: ["**/*.spec.ts", "**/*.spec.tsx", "**/*.test.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/restrict-template-expressions": "off",
    },
  },
  {
    files: ["**/*.spec.ts", "**/*.spec.tsx"],
    extends: [testingLibrary.configs["flat/react"]],
    rules: {
      // A stub component that records what one test's render passes it.
      "@eslint-react/no-nested-component-definitions": "off",
    },
  },
);
