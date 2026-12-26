// the look of the client in rules, so that new screens fit the others
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../client/src");
const files = fs.readdirSync(SRC, { recursive: true }).map(String);
const read = extension => files.filter(file => file.endsWith(extension)).map(file => ({ file, source: fs.readFileSync(path.join(SRC, file), "utf8") }));
const styles = read(".sass");
const components = read(".jsx");

const outside = (property, allowed, exceptions = []) => styles.filter(({ file }) => !exceptions.includes(file)).flatMap(({ file, source }) =>
    [...source.matchAll(new RegExp(`^\\s*${property}: (.+)$`, "gm"))].filter(([, value]) => !allowed.test(value)).map(([, value]) => `${file}: ${property}: ${value}`));

test("corners are 3px, 4px on windows, or round", () => {
    assert.deepEqual(outside("border-radius", /^((3px|4px|999px|50%|0)\s*)+( !important)?$/), []);
});

test("text has one of six sizes", () => {
    // the logo in the header has sizes of its own, main.sass sets the base for rem
    const exceptions = ["common/components/WorkspaceHeader/styles.sass", "common/styles/main.sass"];
    assert.deepEqual(outside("font-size", /^(12px|13px|14px|16px|18px|26px|inherit)$/, exceptions), []);
});

test("there are two fonts, one for text and one for code", () => {
    assert.deepEqual(outside("font-family", /^(inherit|var\(--font-(ui|code)\))$/), []);
});

test("every dialog uses the shared frame", () => {
    // signing in has no close button and no footer
    const exceptions = ["common/components/LoginDialog/LoginDialog.jsx", "common/components/Dialog/Dialog.jsx"];
    assert.deepEqual(components.filter(({ file, source }) => source.includes("<DialogProvider") && !source.includes("<DialogFrame") && !exceptions.includes(file)).map(({ file }) => file), []);
});

test("buttons are primary, secondary or destructive", () => {
    const found = components.flatMap(({ file, source }) => [...source.matchAll(/<Button\b[^>]*?\b(type|variant)=(?:"(\w+)"|\{)/g)]
        .filter(([, attribute, value]) => attribute === "variant" || (value && !["secondary", "destructive"].includes(value))).map(([match]) => `${file}: ${match}`));
    assert.deepEqual(found, []);
});

test("a confirmation names the action and its object", () => {
    const calls = components.flatMap(({ file, source }) => source.split("<ActionConfirmDialog").slice(1).map(rest => ({ file, call: rest.slice(0, rest.indexOf("/>")) })));
    assert.ok(calls.length > 10);
    assert.deepEqual(calls.filter(({ call }) => !/\btitle=/.test(call) || !/\baction=/.test(call)).map(({ file }) => file), []);
});
