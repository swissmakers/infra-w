// finds the text keys the client uses, by reading its source
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../client/src");
const LOCALES = path.join(__dirname, "../../client/public/assets/locales");
const LANGUAGES = fs.readdirSync(LOCALES).filter(file => file.endsWith(".json")).map(file => path.basename(file, ".json"));
const PLURAL = /_(zero|one|two|few|many|other)$/;

const flatten = (value, prefix = "") => Object.entries(value).flatMap(([key, child]) =>
    typeof child === "object" ? flatten(child, `${prefix}${key}.`) : [[prefix + key, child]]);
const readLocale = language => new Map(flatten(JSON.parse(fs.readFileSync(path.join(LOCALES, `${language}.json`), "utf8"))));

const sourceFiles = (directory = SRC) => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.jsx?$/.test(entry.name) ? [file] : [];
});

// const text = (key, values) => t(`settings.backup.${key}`, values)
const WRAPPER = /const (\w+) = (?:useCallback\()?\(?(\w+)(?:, \w+)?\)? =>\s*t\(`([^`]*?)\$\{\2\}([^`]*)`/g;
const wrappersIn = source => [...source.matchAll(WRAPPER)].map(([, name, , prefix, suffix]) => ({ name, prefix, suffix }));

// a page gets the wrapper of its dialog as a prop, so it is defined in a file further up
const inheritedWrappers = (file, sources) => {
    for (let directory = path.dirname(path.dirname(file)); directory.startsWith(SRC); directory = path.dirname(directory)) {
        const found = [...sources].filter(([other]) => path.dirname(other) === directory).flatMap(([, source]) => wrappersIn(source));
        if (found.length) return found;
    }
    return [];
};

const firstArgument = (source, start) => {
    let depth = 0;
    let quote = null;
    for (let index = start; index < source.length; index++) {
        const char = source[index];
        if (quote) {
            if (char === "\\") index++;
            else if (char === quote) quote = null;
            else if (quote === "`" && char === "$" && source[index + 1] === "{") {
                let open = 1;
                for (index += 2; open; index++) open += source[index] === "{" ? 1 : source[index] === "}" ? -1 : 0;
                index--;
            }
        } else if ("\"'`".includes(char)) quote = char;
        else if ("([{".includes(char)) depth++;
        else if (")]}".includes(char) && depth-- === 0) return source.slice(start, index);
        else if (char === "," && depth === 0) return source.slice(start, index);
    }
    return "";
};

// text that is compared or searched for is not a key
const LITERAL = /(===? |!==? |includes\()?(["'`])((?:\\.|\$\{(?:[^{}]|\{[^}]*\})*\}|(?!\2)[^\\\n])*)\2/g;
const literalsIn = expression => [...expression.matchAll(LITERAL)].filter(([, compared]) => !compared).map(match => match[3]);
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// `actions.${editing ? "save" : "add"}` gives both keys, `types.${type}` a pattern
const expand = (key) => {
    const match = key.match(/\$\{((?:[^{}]|\{[^}]*\})*)\}/);
    if (!match) return [key];
    const options = match[1].includes(" ? ") ? literalsIn(match[1].slice(match[1].indexOf(" ? "))) : [];
    return (options.length ? options : ["\0"]).flatMap(option => expand(key.replace(match[0], () => option)));
};

// the first part is one word, further in a placeholder may stand for several
const toPattern = key => key.replace(/^\0/, "\1").split("\0").map(escape).join("[\\w.-]+").replace("\1", "[\\w-]+");

const usedKeys = () => {
    const sources = new Map(sourceFiles().map(file => [file, fs.readFileSync(file, "utf8")]));
    const used = [];
    const mentioned = new Set();
    for (const [file, source] of sources) {
        const own = wrappersIn(source);
        const calls = source.replace(WRAPPER, "");
        const wrappers = [{ name: "t", prefix: "", suffix: "" }, ...own, ...inheritedWrappers(file, sources).filter(({ name }) => !own.some(other => other.name === name))];
        const byName = Map.groupBy(wrappers, ({ name }) => name);
        // names can also come from the properties of a map, such as { backspaceMode: [...] }
        const literals = [...literalsIn(source), ...[...source.matchAll(/(?<=[{,]\s*)(\w+)(?=:)/g)].map(([name]) => name)];
        for (const { prefix, suffix } of wrappers) literals.forEach(literal => mentioned.add(prefix + literal + suffix));
        for (const [name, sameName] of byName) {
            for (const match of calls.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, "g"))) {
                for (const literal of literalsIn(firstArgument(calls, match.index + match[0].length)).flatMap(expand)) {
                    // two components of a file may give the same name to different wrappers
                    const keys = sameName.flatMap(({ prefix, suffix }) => expand(prefix + literal + suffix));
                    used.push({ file: path.relative(SRC, file), key: keys.join(" or ").replaceAll("\0", "*"),
                        pattern: new RegExp(`^(${keys.map(toPattern).join("|")})$`) });
                }
            }
        }
    }
    return { used, mentioned };
};

module.exports = { LANGUAGES, PLURAL, readLocale, usedKeys };
