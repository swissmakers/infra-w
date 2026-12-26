export const keyId = (path, user) => `${path}|${user || ""}`;

// hosts with a wildcard are defaults for others, not servers
export const parseSshConfig = (content) => {
    const hosts = [];
    let host = null;

    for (const line of content.split("\n").map(part => part.trim())) {
        if (!line || line.startsWith("#")) continue;
        const [, key, value] = line.match(/^(\w+)(?:\s+|\s*=\s*)(.+)$/) || [];
        if (!key) continue;

        switch (key.toLowerCase()) {
            case "match":
                host = null;
                break;
            case "host":
                host = value.includes("*") ? null : { name: value, ip: value, port: 22, user: null, keyPaths: [] };
                if (host) hosts.push(host);
                break;
            case "hostname":
                if (host) host.ip = value;
                break;
            case "port":
                if (host) host.port = parseInt(value) || 22;
                break;
            case "user":
                if (host) host.user = value;
                break;
            case "identityfile": {
                const path = value.replace(/^["']|["']$/g, "");
                if (host && !path.includes("*")) host.keyPaths.push(path);
            }
        }
    }
    return hosts;
};

// one entry per key file and user, because an identity holds both
export const keysOf = (hosts) => {
    const keys = new Map();
    for (const { user, keyPaths } of hosts) {
        for (const path of keyPaths) keys.set(keyId(path, user), { id: keyId(path, user), path, user, name: path.split("/").pop() });
    }
    const list = [...keys.values()];
    return list.map(key => key.user && list.some(other => other !== key && other.path === key.path) ? { ...key, name: `${key.name} (${key.user})` } : key);
};
