import assert from "node:assert/strict";
import test from "node:test";
import { commandOptions, parseCommand } from "./commands";

test("only a leading command word is reserved; submission matches the whole word", () => {
  for (const text of [
    "try /weather",
    "https://example.org",
    "/a/b",
    "//path",
    "/file.md",
  ]) {
    assert.equal(parseCommand(text), undefined);
  }
  assert.equal(parseCommand("  /weather \t")?.command?.name, "weather");
  assert.equal(parseCommand("/weather   New York  ")?.args, "New York");
  for (const text of ["/", "/we", "/weather2", "/unknown", "/天气"]) {
    assert.equal(parseCommand(text)?.command, undefined);
    assert.ok(parseCommand(text));
  }
});

test("completion replaces just the token under a collapsed caret, without truncating the draft", () => {
  assert.equal(commandOptions("/", 1, 1)[0].name, "weather");
  const draft = "  /wex   keep  this ";
  const [option] = commandOptions(draft, 5, 5);
  assert.equal(option.value, "  /weather   keep  this ");
  assert.equal(option.caret, 10);
  for (const [start, end] of [
    [1, 1],
    [3, 5],
    [6, 6],
    [7, 7],
  ]) {
    assert.deepEqual(commandOptions(draft, start, end), []);
  }
  assert.deepEqual(commandOptions("/ " + "x".repeat(298), 1, 1), []);
});
