import test from "node:test";
import assert from "node:assert/strict";

import { EXAMPLE_PREFIX, isExampleText } from "../src/shared/utilities/exampleContent.js";

test("example titles are recognised however the dash is typed", () => {
  for (const title of [`${EXAMPLE_PREFIX} IoT workshop`, "EXAMPLE - Course", "example — test", "  Example–x"]) assert.equal(isExampleText(title), true, title);
  for (const title of ["Examples of our work", "IoT workshop example", "Example projects for students", "", null]) assert.equal(isExampleText(title), false, String(title));
});
