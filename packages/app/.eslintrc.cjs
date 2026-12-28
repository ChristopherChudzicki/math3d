const fs = require("fs");
const path = require("path");

// The online @iconify/react fetches icons named by string ("lucide:x") at
// runtime; the offline build only renders imported icon data.
const iconifyOnline = {
  name: "@iconify/react",
  message: 'Import from "@iconify/react/offline".',
};

// The app is built on Base UI + CSS Modules (docs/adr/0006).
const noMui = {
  group: ["@mui/*", "@emotion/*"],
  message: "MUI and Emotion are not dependencies; build on Base UI via src/ui.",
};

// Base UI is wrapped by components in src/ui; everything else uses those.
const baseUi = {
  group: ["@base-ui/react", "@base-ui/react/*"],
  message: "Use a component from src/ui instead of Base UI directly.",
};

// Layout tiers (docs/adr/0007): shared -> features -> app, one-way.
const SHARED = ["ui", "util", "services", "store", "config", "types"].map(
  (dir) => `./src/${dir}`,
);
const GENERIC_SHARED = ["ui", "util", "services", "config", "types"].map(
  (dir) => `./src/${dir}`,
);
const features = fs
  .readdirSync(path.join(__dirname, "src/features"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

// Imports leaving a module's own folder use @/ paths (Bulletproof's "absolute
// imports"). The Worker is exempt: its tsconfig has no @/ alias.
const noParentImports = {
  group: [".."],
  message: "Import from outside this folder with an @/ path.",
};

// The path zones below keep renderer folders out of spec/ and shared/; this
// keeps renderer packages out (docs/adr/0009).
// Anchored: a bare "three" would also match the @/…/viewport/three folder.
const RENDERER_PACKAGES = ["/three", "/three/*", "/mathbox*"];
const noRendererPackages = {
  group: RENDERER_PACKAGES,
  message:
    "viewport/spec and viewport/shared are renderer-neutral; renderer code goes in its own folder.",
};
// `three` here is MathBox's copy; @math3d/renderer-three carries its own.
const threeAdapter = {
  group: RENDERER_PACKAGES,
  message:
    "viewport/three is a thin adapter; three.js code goes in @math3d/renderer-three.",
};

// MathBox and its `three` load only inside viewport/mathbox, behind the
// React.lazy in mathbox/Viewport, so they never reach the main bundle.
const mathboxPackages = {
  group: RENDERER_PACKAGES,
  message:
    "Import three/mathbox* only in viewport/mathbox; elsewhere they land in the main bundle. three.js code goes in @math3d/renderer-three.",
};

// The three.js renderer stays behind the one React.lazy in
// three/ThreeViewport, so it never reaches the main bundle. A dynamic
// import() is not checked by this rule.
const rendererThree = {
  group: ["@math3d/renderer-three"],
  message:
    "@math3d/renderer-three loads only through three/ThreeViewport (React.lazy).",
};

// A read of route state throws off that route (`getRouteApi`'s hooks, or a
// hook's `from:`), and shared code and overlays render on every page. See
// docs/adr/0012.
const routeReads = {
  name: "@tanstack/react-router",
  importNames: [
    "getRouteApi",
    "useSearch",
    "useParams",
    "useMatch",
    "useLoaderData",
    "useLoaderDeps",
    "useRouteContext",
  ],
  message:
    "Outside MainPage and FramePage, read the URL with useRootSearch or useRouteSceneKey (services/navigation/urlState).",
};

// ESLint overrides replace a rule's options rather than merging them, so every
// override builds its pattern list here.
const restrictedImports = ({
  allowBaseUi = false,
  allowParentImports = false,
  allowRouteReads = false,
  rendererPackages = mathboxPackages,
} = {}) => ({
  paths: [iconifyOnline, ...(allowRouteReads ? [] : [routeReads])],
  patterns: [
    ...(allowBaseUi ? [] : [baseUi]),
    noMui,
    ...(allowParentImports ? [] : [noParentImports]),
    rendererThree,
    ...(rendererPackages ? [rendererPackages] : []),
  ],
});

// The route files, the tree generated from them, and the router built on it.
const ROUTE_MODULES = ["routes", "routeTree.gen.ts", "router.ts"];

const VIEWPORT = "./src/features/viewport";
const RENDERER_DIRS = ["mathbox", "three"];

const layoutZones = [
  ...features.map((feature) => ({
    target: `./src/features/${feature}`,
    from: "./src/features",
    except: [`./${feature}`],
    message:
      "Features don't import each other; compose them in src/app (docs/adr/0007).",
  })),
  {
    target: "./src/features",
    from: "./src/app",
    message: "Features don't import the app tier (docs/adr/0007).",
  },
  {
    target: SHARED,
    from: ["./src/features", "./src/app"],
    message: "Shared code doesn't import features or the app tier.",
  },
  {
    target: "./src/ui",
    from: ["./src/store", "./src/services", "./src/config", "./src/worker"],
    message: "src/ui holds generic components that know nothing about the app.",
  },
  {
    target: "./src/store/scene",
    from: "./src/ui",
    message: "The scene model is headless.",
  },
  {
    target: GENERIC_SHARED,
    from: "./src/store/scene",
    message: "Generic shared code doesn't depend on the scene model.",
  },
  {
    target: "./src/store/scene/state",
    from: "./src/store/scene/evaluation",
    message: "Evaluation builds on scene state, not the reverse.",
  },
  {
    target: "./src/worker",
    from: "./src",
    except: [
      "./worker",
      "./store/scene/sceneTitle.ts",
      "./config/sceneKey.ts",
      "./config/pageTitle.ts",
    ],
    message:
      "The edge Worker runs in workerd; it imports only sceneTitle, sceneKey and pageTitle from the app.",
  },
  ...RENDERER_DIRS.map((dir) => ({
    target: `${VIEWPORT}/${dir}`,
    from: RENDERER_DIRS.filter((other) => other !== dir).map(
      (other) => `${VIEWPORT}/${other}`,
    ),
    message:
      "The renderers don't import each other; share code via shared/ or spec/.",
  })),
  {
    target: "./src/app",
    from: `${VIEWPORT}/mathbox`,
    except: ["./Viewport.tsx"],
    message:
      "Import the MathBox viewport from mathbox/Viewport; anything else in mathbox/ pulls MathBox into the main bundle.",
  },
  {
    target: `${VIEWPORT}/shared`,
    from: VIEWPORT,
    except: ["./shared"],
    message:
      "viewport/shared is imported by the renderers and spec/; it imports none of them.",
  },
  {
    target: `${VIEWPORT}/spec`,
    from: VIEWPORT,
    except: ["./spec", "./shared"],
    message:
      "viewport/spec produces renderer-neutral specs and imports no renderer.",
  },
  {
    // Route files import their pages, so the rest of src/app importing one, or
    // the tree and router built on them, would make an import cycle.
    target: fs
      .readdirSync(path.join(__dirname, "src/app"))
      // A route module's spec can't close a cycle: nothing imports it.
      .filter((name) => !ROUTE_MODULES.includes(name.replace(".spec.", ".")))
      .map((name) => `./src/app/${name}`),
    from: ROUTE_MODULES.map((name) => `./src/app/${name}`),
    message:
      "src/app imports no route file, route tree or router; a route file imports its page (docs/adr/0012).",
  },
  {
    target: "./src",
    from: "./vite-plugins",
    message: "vite-plugins is build-time Node code; the app never imports it.",
  },
  {
    target: "./vite-plugins",
    from: "./src",
    except: ["./app/pages/HelpPage/groups.ts", "./app/pages/HelpPage/types.ts"],
    message: "Build-time plugins import only the Help doc groups and types.",
  },
];

module.exports = {
  // ESLint skips dot-directories unless un-ignored.
  ignorePatterns: ["!.storybook"],
  settings: {
    "import/resolver": {
      typescript: {
        // No "types" condition: all @iconify-icons/lucide icons share one types
        // file, so import/no-duplicates would report two icons as one module.
        conditionNames: ["import", "require", "node", "default"],
      },
    },
  },
  rules: {
    "import/no-restricted-paths": [
      "error",
      { basePath: __dirname, zones: layoutZones },
    ],
    "no-restricted-imports": [
      "error",
      restrictedImports({ allowParentImports: true }),
    ],
    // Safari drops a <ul>'s list semantics under `list-style: none` unless
    // role="list" is explicit. nav/navigation is the rule's own default.
    "jsx-a11y/no-redundant-roles": [
      "error",
      { nav: ["navigation"], ul: ["list"] },
    ],
  },
  overrides: [
    {
      files: ["src/**"],
      excludedFiles: ["src/worker/**"],
      rules: {
        "no-restricted-imports": ["error", restrictedImports()],
      },
    },
    {
      files: ["src/ui/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          restrictedImports({ allowBaseUi: true }),
        ],
      },
    },
    {
      files: [
        "src/features/viewport/spec/**",
        "src/features/viewport/shared/**",
      ],
      rules: {
        "no-restricted-imports": [
          "error",
          restrictedImports({ rendererPackages: noRendererPackages }),
        ],
      },
    },
    {
      files: ["src/features/viewport/three/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          restrictedImports({ rendererPackages: threeAdapter }),
        ],
      },
    },
    {
      files: ["src/features/viewport/mathbox/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          restrictedImports({ rendererPackages: null }),
        ],
      },
    },
    // The route pages render only on their own routes; urlState is the read
    // API everything else uses.
    {
      files: [
        "src/app/pages/MainPage/**",
        "src/app/pages/FramePage/**",
        "src/services/navigation/urlState.ts",
      ],
      rules: {
        "no-restricted-imports": [
          "error",
          restrictedImports({ allowRouteReads: true }),
        ],
      },
    },
    // test_util renders the whole app, so production code importing it would
    // reach src/app (and ship test helpers) without crossing a zone.
    {
      files: ["src/**"],
      excludedFiles: [
        "**/*.spec.ts?(x)",
        "**/__tests__/**",
        "**/__mocks__/**",
        "**/*.stories.tsx",
        "src/test_util/**",
        "src/setupTests.ts",
      ],
      rules: {
        "import/no-restricted-paths": [
          "error",
          {
            basePath: __dirname,
            zones: [
              ...layoutZones,
              {
                target: "./src",
                from: "./src/test_util",
                message: "test_util is for tests.",
              },
            ],
          },
        ],
      },
    },
    // renderTestApp and the router test helpers are async: a missing `await`
    // would let a negative assertion pass against an empty page.
    {
      files: ["src/**/*.spec.ts?(x)", "src/test_util/**"],
      rules: {
        "@typescript-eslint/no-floating-promises": "error",
        // `void promise` marks a deliberately unawaited one.
        "no-void": ["error", { allowAsStatement: true }],
      },
    },
    // Vite's native config loader runs these in Node, which needs the
    // extension on a relative import.
    {
      files: ["vite.config.ts", "vite-plugins/**"],
      rules: {
        "import/extensions": ["error", "ignorePackages", { ts: "always" }],
      },
    },
    // The edge Worker (src/worker) is typechecked with Workers types via its
    // own tsconfig, excluded from the app's main tsconfig. Point ESLint's
    // typed-linting parser at that project so worker sources lint under the
    // same rules.
    {
      files: ["src/worker/**/*.ts"],
      parserOptions: {
        project: "./src/worker/tsconfig.json",
      },
    },
  ],
};
