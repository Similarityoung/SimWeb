import assert from "node:assert/strict";
import test from "node:test";
import { resolveTopicLanguage } from "./language.server";

test("Accept-Language selects zh-CN when Chinese is highest-weighted", () => {
  for (const header of [
    "zh-CN,zh;q=0.9,en;q=0.8",
    "zh-TW",
    "zh-Hans",
    "zh-Hant-HK,en-US;q=0.7",
    "ZH-cn",
    "zh",
    "en;q=0.5,zh-CN;q=0.9",
    "fr-FR;q=0.5, zh-TW;q=0.8",
    "en-US;q=0, zh-CN;q=0.5",
    "zh-CN;Q=0.9, en;q=0.5",
    "zh-CN;q=0.9, en-US;q=0.9",
    "en;q=0.8, , zh-CN;q=0.9",
    "invalid;q=abc, zh-CN;q=0.7, en;q=0.6",
  ]) {
    assert.equal(resolveTopicLanguage(header), "zh-CN", header);
  }
});

test("Accept-Language defaults to en for non-Chinese priority, missing, or malformed values", () => {
  for (const header of [
    null,
    undefined,
    "",
    "   ",
    "en-US,en;q=0.9,zh-CN;q=0.8",
    "en-US;q=0.9, zh-CN;q=0.9",
    "fr-FR",
    "fr-FR, zh-CN;q=0.8",
    "*",
    "*, zh-CN;q=0.8",
    "zh-CN;q=0",
    "zh-CN;q=0, en;q=0.5",
    "zh-CN;q=1.5",
    "zh-CN;q=-0.1",
    "zh-CN;q=abc",
    "zh-CN;q=0.1234",
    "zh-CN;foo=bar",
    "zh-CN;q=0.9;extra=1",
    "zh_CN",
    ";;;",
    "zh-CN,".repeat(500),
  ]) {
    assert.equal(resolveTopicLanguage(header), "en", String(header));
  }
});
