import { execFileSync } from "node:child_process";

/**
 * Throws unless git ignores `dir` (or it is outside any repository): audit
 * outputs hold scene keys, which never go in a commit.
 */
export const assertGitignored = (dir: string) => {
  try {
    execFileSync("git", ["-C", dir, "check-ignore", "-q", "."], {
      stdio: "ignore",
    });
  } catch (err) {
    // 1: not ignored. 128: not in a repository.
    if ((err as { status?: number }).status === 1) {
      throw new Error(
        `${dir} isn't gitignored; audit outputs hold scene keys`,
        { cause: err },
      );
    }
  }
};
