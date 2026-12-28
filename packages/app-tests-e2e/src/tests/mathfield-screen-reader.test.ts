import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { test } from "@/fixtures/users";
import { focusCoords } from "@/utils/mathfield";
import { getByFieldLabel } from "@/utils/selectors";

/**
 * Collects the text that polite live regions take from now on: what a screen
 * reader announces.
 */
const recordAnnouncements = (page: Page) =>
  page.evaluate(() => {
    const announced: string[] = [];
    Object.assign(window, { announced });
    new MutationObserver((records) => {
      const regions = records.map(
        ({ target }) =>
          (target instanceof Element ? target : target.parentElement)?.closest(
            "[aria-live=polite]",
          ),
      );
      new Set(regions).forEach((region) => {
        if (!region) return;
        // Not `textContent`, which has the typeset math next to its spoken form.
        const spoken = region.cloneNode(true) as Element;
        spoken.querySelectorAll("[aria-hidden=true]").forEach((el) => {
          el.remove();
        });
        const text = spoken.textContent?.trim();
        if (text) announced.push(text);
      });
    }).observe(document, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

const announcements = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { announced: string[] }).announced);

test("A math field's error is announced when typing pauses, and not after each key", async ({
  page,
  prepareScene,
}) => {
  const coords = String.raw`\left[1,2,3\right]`;
  const mf = await focusCoords(page, prepareScene, coords);
  await page.keyboard.press("End");
  await recordAnnouncements(page);

  // `[1,2,3]+` and `[1,2,3]+q` are both errors.
  await page.keyboard.type("+q", { delay: 50 });
  await expect(page.getByRole("tooltip")).toHaveText(/^Undefined symbol/);
  expect(await announcements(page)).toEqual([]);
  await expect
    .poll(() => announcements(page))
    .toEqual(["Undefined symbol 'Q'"]);

  // Fixed: the error goes at once, with nothing to announce.
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(mf).toHaveAttribute("aria-invalid", "false");
  expect(await announcements(page)).toHaveLength(1);
});

test("An error already in a math field is described, not announced, when focus returns", async ({
  page,
  prepareScene,
}) => {
  const mf = await focusCoords(page, prepareScene, "1+");
  await recordAnnouncements(page);
  await getByFieldLabel(page, "Description").last().focus();
  await expect(page.getByRole("tooltip")).toBeHidden();
  await expect(mf).toHaveAccessibleDescription(/^Unexpected end/);
  await expect(mf).toHaveAttribute("aria-invalid", "true");

  await mf.focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  // Longer than the pause in typing that an announcement waits for.
  await page.waitForTimeout(1200);
  expect(await announcements(page)).toEqual([]);
});
