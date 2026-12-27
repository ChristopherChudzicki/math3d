/**
 * Opt into vite's strict `import.meta.env`. Without it, `ImportMetaEnv` extends
 * `Record<string, any>` (`vite/types/importMeta.d.ts`), so the types below would
 * constrain nothing and a typo would type-check.
 */
interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

type ValidatedEnv =
  import("@julr/vite-plugin-validate-env").ImportMetaEnvAugmented<
    typeof import("../../env.schema").default
  >;

/** Declared in env.schema.ts; a build missing a required one fails. */
interface ImportMetaEnv extends Readonly<ValidatedEnv> {}
