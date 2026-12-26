const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readdirSync, readFileSync } = require("node:fs");
const path = require("node:path");
const { readLocale } = require("./support/locale-keys.cjs");

const root = path.join(__dirname, "..");
const plain = text => text.toLowerCase().replace(/[….:]+$/u, "").trim();
const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const labels = [...readLocale("en").values()].map(text => new RegExp(`^${plain(text).split(/\{\{\w+\}\}/).map(escaped).join("\\S+")}$`, "u"));
const EXTERNAL = new Set(["Profile → Keys inspector → Private", "Add from → NetBox", "Add from → Proxmox"]);

test("menu paths in the documentation use the names shown in the interface", () => {
    const files = ["README.md", ...readdirSync(path.join(root, "docs")).filter(name => name.endsWith(".md")).map(name => `docs/${name}`)];
    const paths = files.flatMap(file => [...readFileSync(path.join(root, file), "utf8").matchAll(/\*\*([^*\n]+)\*\*/gu)]
        .filter(([, text]) => /→|->/u.test(text)).map(([, text]) => ({ file, text })));
    assert.ok(paths.length > 20, "the menu paths were found");
    const unknown = paths.filter(({ text }) => !EXTERNAL.has(text))
        .flatMap(({ file, text }) => text.split(/→|->/u).filter(part => !labels.some(label => label.test(plain(part)))).map(part => `${file}: "${part.trim()}" in "${text}"`));
    assert.deepEqual(unknown, []);
});
