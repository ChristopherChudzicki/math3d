import * as fs from "node:fs";
import { expect, test } from "vitest";
import { clearTokens, loadTokens, saveTokens } from "./credentials.ts";
import { makeConfig, makeTokens } from "./test_util/index.ts";

test("a saved login is read back", () => {
  const config = makeConfig();
  const tokens = makeTokens();
  saveTokens(config, tokens);
  expect(loadTokens(config)).toEqual(tokens);
});

test("there is no login before one is saved", () => {
  expect(loadTokens(makeConfig())).toBeUndefined();
});

test("only the owner can read the file, even one that was readable by all", () => {
  const config = makeConfig();
  saveTokens(config, makeTokens());
  fs.chmodSync(config.credentialsFile, 0o644);

  saveTokens(config, makeTokens());

  expect(fs.statSync(config.credentialsFile).mode & 0o777).toBe(0o600);
});

test("each server has its own login", () => {
  const production = makeConfig();
  const local = { ...production, apiUrl: "http://localhost:8000" };
  const productionTokens = makeTokens();
  saveTokens(production, productionTokens);
  saveTokens(local, makeTokens());

  clearTokens(local);

  expect(loadTokens(local)).toBeUndefined();
  expect(loadTokens(production)).toEqual(productionTokens);
});

test("a file cut short counts as no login, and the next login replaces it", () => {
  const config = makeConfig();
  saveTokens(config, makeTokens());
  fs.writeFileSync(config.credentialsFile, '{"https://api');

  expect(loadTokens(config)).toBeUndefined();

  const tokens = makeTokens();
  saveTokens(config, tokens);
  expect(loadTokens(config)).toEqual(tokens);
});
