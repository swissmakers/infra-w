const { test } = require("node:test");
const assert = require("node:assert/strict");
const { LANGUAGES, PLURAL, readLocale, usedKeys } = require("./support/locale-keys.cjs");

const texts = new Map(LANGUAGES.map(language => [language, readLocale(language)]));
const english = texts.get("en");
const names = [...new Set([...english.keys()].map(key => key.replace(PLURAL, "")))];
const placeholders = text => (text.match(/\{\{\w+\}\}/g) || []).sort();

test("every language has the same texts with the same placeholders", () => {
    for (const [language, entries] of texts) {
        assert.deepEqual([...entries.keys()].sort(), [...english.keys()].sort(), `texts of ${language}`);
        for (const [key, text] of entries) {
            assert.ok(text.trim(), `${language}: ${key} is empty`);
            assert.deepEqual(placeholders(text), placeholders(english.get(key)), `${language}: ${key}`);
        }
    }
});

test("every text the client asks for exists, and every text is used", () => {
    const { used, mentioned } = usedKeys();
    assert.ok(used.length > 1000, "the client's texts were found");
    const missing = used.filter(({ pattern }) => !names.some(name => pattern.test(name))).map(({ key, file }) => `${key} in ${file}`);
    assert.deepEqual([...new Set(missing)], []);
    assert.deepEqual(names.filter(name => !mentioned.has(name) && !used.some(({ pattern }) => pattern.test(name))), []);
});

// one word for one thing, short and plain sentences, and the same way to address people everywhere
const words = (list, flags = "iu") => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, flags);
const UNTIDY = /\.\.\.|^\s|\s$|\p{L}'\p{L}/u;
const AVOID = {
    en: words("successful|successfully|failed to|please|login|logout|log in|log out|enabled?|disabled?|PVE|keybinds?"),
    de: words("Sie|Ihre?[nmrs]?|Ihnen|\\p{L}*ß\\p{L}*|erfolgreich|bitte", "u"),
    fr: words("tu|tes|ton|ta|toi|avec succès|veuillez"),
    it: words("con successo|Lei", "u"),
    es: words("usted|introduzca|seleccione|con éxito|correctamente|por favor"),
};
const PREVIEW = "settings.terminal.preview.text";

test("texts keep the agreed wording", () => {
    const found = [];
    for (const [language, entries] of texts) {
        for (const [key, text] of entries) {
            const match = key !== PREVIEW && (text.match(UNTIDY) || text.match(AVOID[language]));
            if (match) found.push(`${language} ${key}: "${match[0]}" in "${text}"`);
        }
    }
    assert.deepEqual(found, []);
});
