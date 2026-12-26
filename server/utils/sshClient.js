const sshd = require("ssh2");
const { getIdentityCredentials, listIdentities } = require("../controllers/identity");
const Entry = require("../models/Entry");
const EntryIdentity = require("../models/EntryIdentity");
const Identity = require("../models/Identity");
const { withHostKeyCheck } = require("./hostKeys");

const CONNECT_TIMEOUT = 30000;

// without this every small packet (a keystroke, an SFTP request) waits about 40 ms for the previous one to be acknowledged
const connect = (ssh, options) => {
    ssh.connect(options);
    ssh.setNoDelay(true);
};

const buildSSHOptions = (identity, credentials, entryConfig) => {
    const base = { host: entryConfig.ip, port: entryConfig.port, username: identity.username, tryKeyboard: true };

    if (identity.type === "password" || identity.type === "password-only") {
        return { ...base, password: credentials.password };
    }
    if (identity.type === "both") {
        return { 
            ...base, 
            privateKey: credentials["ssh-key"], 
            passphrase: credentials.passphrase,
            password: credentials.password,
            authHandler: (methodsLeft, partialSuccess, cb) => {
                if (methodsLeft === null) return cb('publickey');
                if (methodsLeft.includes('password') && partialSuccess) return cb('password');
                if (methodsLeft.includes('publickey') && !partialSuccess) return cb('publickey');
                if (methodsLeft.includes('password')) return cb('password');
                if (methodsLeft.includes('keyboard-interactive')) return cb('keyboard-interactive');
                return cb(false);
            }
        };
    }
    return { ...base, privateKey: credentials["ssh-key"], passphrase: credentials.passphrase };
};

const forwardToTarget = async (lastJumpConnection, targetEntry) => {
    return new Promise((resolve, reject) => {
        lastJumpConnection.ssh.forwardOut(
            "127.0.0.1", 0,
            targetEntry.config.ip, targetEntry.config.port,
            (err, stream) => {
                if (err) return reject(new Error(`Port forward to target failed: ${err.message}`));
                resolve(stream);
            },
        );
    });
};

// the jump hosts of an entry with the identity the connecting account would use on each
const jumpHostIdentities = async (jumpHostIds, accountId) => {
    const accessibleIds = new Set((await listIdentities(accountId)).map(i => i.id));
    const hops = [];

    for (const jumpHostId of jumpHostIds) {
        const jumpEntry = await Entry.findByPk(jumpHostId);
        if (!jumpEntry || jumpEntry.config?.protocol !== "ssh") {
            throw new Error(`Jump host ${jumpHostId} not found or is not an SSH server`);
        }

        const entryIdentities = await EntryIdentity.findAll({
            where: { entryId: jumpEntry.id },
            order: [["isDefault", "DESC"]],
        });

        let jumpIdentity = null;
        for (const ei of entryIdentities) {
            if (!accessibleIds.has(ei.identityId)) continue;
            jumpIdentity = await Identity.findByPk(ei.identityId);
            if (jumpIdentity) break;
        }

        if (!jumpIdentity) throw new Error(`No accessible identity for jump host ${jumpEntry.name}`);
        hops.push({ jumpEntry, jumpIdentity });
    }

    return hops;
};

const establishJumpHosts = async (jumpHostIds, accountId, access) => {
    const connections = [];

    try {
        const hops = await jumpHostIdentities(jumpHostIds, accountId);
        for (const [i, { jumpEntry, jumpIdentity }] of hops.entries()) {
            const jumpCredentials = await getIdentityCredentials(jumpIdentity.id, access);

            const jumpSsh = new sshd.Client();
            const jumpOptions = buildSSHOptions(jumpIdentity, jumpCredentials, jumpEntry.config);
            const explainJumpError = withHostKeyCheck(jumpOptions, accountId);

            if (i > 0) {
                await new Promise((resolve, reject) => {
                    connections[i - 1].ssh.forwardOut(
                        "127.0.0.1", 0,
                        jumpEntry.config.ip, jumpEntry.config.port,
                        (err, stream) => {
                            if (err) return reject(new Error(`Port forward failed through ${connections[i - 1].entry.name}: ${err.message}`));
                            jumpOptions.sock = stream;
                            resolve();
                        },
                    );
                });
            }

            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error(`Timeout connecting to ${jumpEntry.name}`)), CONNECT_TIMEOUT);
                jumpSsh.once("ready", () => {
                    clearTimeout(timeout);
                    resolve();
                });
                jumpSsh.once("error", (err) => {
                    clearTimeout(timeout);
                    reject(explainJumpError(err));
                });
                connect(jumpSsh, jumpOptions);
            });

            connections.push({ ssh: jumpSsh, entry: jumpEntry });
        }

        return connections;
    } catch (error) {
        connections.forEach(conn => conn.ssh.end());
        throw error;
    }
};

const PASSWORD_PROMPT = /pass|kennwort/i;

// a second password prompt means the password was rejected, so it goes to the user
const answerPrompts = (credentials, onPrompt) => {
    let passwordSent = false;
    return (name, instructions, lang, prompts, finish) => {
        if (!onPrompt) return finish(prompts.map(prompt => (!prompt.echo && credentials.password) || ""));

        const answers = prompts.map(prompt => (!passwordSent && credentials.password && PASSWORD_PROMPT.test(prompt.prompt) ? credentials.password : null));
        if (answers.some(answer => answer !== null)) passwordSent = true;
        const open = prompts.map((prompt, index) => ({ prompt: prompt.prompt, echo: Boolean(prompt.echo), index })).filter(({ index }) => answers[index] === null);
        if (!open.length) return finish(answers);

        onPrompt({ instructions: [name, instructions].filter(Boolean).join("\n"), prompts: open.map(({ prompt, echo }) => ({ prompt, echo })) })
            .then(given => open.forEach(({ index }, position) => { answers[index] = String(given?.[position] ?? ""); }), () => {})
            .finally(() => finish(answers.map(answer => answer ?? "")));
    };
};

// keepAlive: file transfers have no user in front of them who would notice a dead connection, so the client checks.
// Terminals do without it, a device that ignores keepalive requests would be disconnected.
// access: who asks for the stored credentials, see utils/credentialSources.
const createSshClient = async (entry, identity, accountId, { onPrompt, keepAlive = false, access } = {}) => {
    const credentials = identity.isDirect && identity.directCredentials
        ? identity.directCredentials : await getIdentityCredentials(identity.id, access);
    const options = { ...buildSSHOptions(identity, credentials, entry.config), ...(keepAlive && { keepaliveInterval: 30000, keepaliveCountMax: 3 }) };
    const jumpHostIds = entry.config?.jumpHosts || [];
    const jumps = jumpHostIds.length ? await establishJumpHosts(jumpHostIds, accountId, access) : [];
    const closeJumps = () => jumps.forEach(conn => { try { conn.ssh.end(); } catch {} });

    try {
        if (jumps.length) options.sock = await forwardToTarget(jumps.at(-1), entry);
    } catch (error) {
        closeJumps();
        throw error;
    }

    const explainError = withHostKeyCheck(options, accountId);
    const ssh = new sshd.Client();
    // prepended so the callers' error handlers see why a host key was refused
    ssh.prependListener("error", explainError);
    ssh.on("keyboard-interactive", answerPrompts(credentials, onPrompt));
    ssh.on("close", closeJumps);
    connect(ssh, options);
    return ssh;
};

const waitForReady = (ssh, timeout = CONNECT_TIMEOUT) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { ssh.end(); reject(new Error("SSH timeout")); }, timeout);
    ssh.once("ready", () => { clearTimeout(timer); resolve(ssh); });
    ssh.once("error", error => { clearTimeout(timer); reject(error); });
});

module.exports = { createSshClient, waitForReady, establishJumpHosts, jumpHostIdentities };
