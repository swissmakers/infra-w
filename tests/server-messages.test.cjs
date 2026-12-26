// the server answers in English; the client gives its errors the texts of the interface
const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readLocale } = require("./support/locale-keys.cjs");

const SERVER = path.join(__dirname, "../server");
const sources = fs.readdirSync(SERVER, { recursive: true }).map(String).filter(file => file.endsWith(".js") && !file.startsWith("migrations"))
    .map(file => fs.readFileSync(path.join(SERVER, file), "utf8"));

let client;
before(async () => { client = await import("../client/src/common/utils/serverMessages.js"); });

const TEXT = "(\"(?:\\\\.|[^\"])*\"|'(?:\\\\.|[^'])*'|`[^`]*`)";
const ERRORS = [`code: (?:20[1-6]|[45]\\d\\d),(?: success: false,)? message: ${TEXT}`, `status\\([45]\\d\\d\\)\\.json\\(\\{ message: ${TEXT}`,
    `sendError\\(ws, ${TEXT}`, `getErrMsg\\(err, ${TEXT}`, `(?:fail\\(\\d+|lockedError\\(|fail\\([^"]*?\\d+), ?${TEXT}`, `lockedError\\(${TEXT}`, `new Error\\(${TEXT}`].map(source => new RegExp(source, "g"));
const sentErrors = () => [...new Set(sources.flatMap(source => ERRORS.flatMap(pattern => [...source.matchAll(pattern)].map(([, text]) => text.slice(1, -1)))))]
    .map(text => text.replace(/\$\{[^}]*\}/g, "7").replace(/: $/, ": a cause"));

const NEVER_SHOWN = [
    // wrong calls of the API, the interface never makes them
    "Cannot delete internal authentication provider", "Direct connections are not supported for Proxmox entries", "Entry missing vmid",
    "Internal authentication provider can only be enabled or disabled", "Invalid NetBox protocol port", "Invalid action", "Invalid backup filename", "Invalid entry type",
    "Invalid key", "Invalid member account ID", "Invalid organization ID", "Invalid passkey ID", "Invalid path or algorithm", "Invalid path or mode", "Invalid type",
    "Missing parameters", "Missing required parameters", "Name and color are required", "No paths provided", "No updates provided", "No webhook URL is set",
    "Only NetBox syncs can be previewed", "SMB share is required", "The provided role is invalid", "Unknown provider type: 7", "Unsupported NetBox protocol: 7",
    "Unsupported algorithm", "Unsupported entry type: 7", "Unsupported integration type", "You need to provide a correct id",
    // API tokens and missing sign-ins
    "The API token is not valid or has expired", "The vault cannot be opened with an API token", "This API token can only read",
    "This endpoint cannot be used with an API token", "You need to provide the 'authorization' header", "You need to provide the token in the 'authorization' header",
    // the sign-in dialog asks for the code instead
    "TOTP is required for this account",
    // only in the server's log
    "ENCRYPTION_KEY not found in environment variables", "Migration 7 must export an 'up' function", "The upload stalled",
    "ENCRYPTION_KEY not found. Set it via Docker secret (/run/secrets/encryption_key) or environment variable.",
];

test("every error of the server has a text, or is never shown", () => {
    const errors = sentErrors();
    assert.ok(errors.length > 150, "the server's errors were found");
    const open = errors.filter(message => !client.matchServerMessage(message));
    assert.deepEqual(open.filter(message => !NEVER_SHOWN.includes(message)), []);
    assert.deepEqual(NEVER_SHOWN.filter(message => !open.includes(message)), [], "no longer needed in the list");
});

test("the client only waits for messages the server still sends", () => {
    const all = sources.join("\n");
    assert.deepEqual(client.OWN_MESSAGES.filter(message => !all.includes(message)), []);
});

test("every message leads to a text", () => {
    const texts = readLocale("en");
    assert.deepEqual(client.TEXT_KEYS.filter(key => !texts.has(key)), []);
});

test("names and causes find their way into the text", () => {
    const texts = readLocale("en");
    const t = (key, values = {}) => (texts.get(key) ?? values.defaultValue).replace(/\{\{(\w+)\}\}/g, (_, name) => values[name]);
    const text = message => client.serverText(t, message);
    assert.equal(text("Port forward failed through jump-01: (SSH) Channel open failure: Connection refused"),
        "The jump host jump-01 could not pass on the connection: The server refused the connection. Check the address and the port.");
    assert.equal(text("Connection failed: something new"), "That did not work: something new");
    assert.equal(text("firstName length must be at least 2 characters long"), "First name: at least 2 characters.");
    assert.equal(text("config.macAddress with value \"x\" fails to match the required pattern: /x/"), "Enter a MAC address such as 00:1A:2B:3C:4D:5E.");
    assert.equal(text("NetBox sync complete: created 3, updated 12, deleted 0."), "Synced: 3 added, 12 updated, 0 removed.");
    assert.equal(text("An answer nobody has seen yet"), "An answer nobody has seen yet");
    assert.equal(text(undefined), undefined);
});
