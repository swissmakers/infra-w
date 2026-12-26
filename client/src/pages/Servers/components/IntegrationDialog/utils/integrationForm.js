import { protocolPort } from "@/common/utils/protocols.js";

// the server never returns secrets, this placeholder keeps the stored one
const SECRET_UNCHANGED = "********";
const LIST_FIELDS = ["includeDeviceRoles", "excludeDeviceRoles", "includeVmRoles", "excludeVmRoles", "includeTags", "excludeTags"];

const csvToArray = value => String(value || "").split(",").map(part => part.trim()).filter(Boolean);
const arrayToCsv = items => (items || []).join(", ");
const action = (protocol, port) => ({ protocol, port: Number(port) || protocolPort(protocol), renderer: ["rdp", "vnc"].includes(protocol) ? "guac" : "terminal" });

// where the server keeps the value of each kind of condition; custom fields have a name and a value of their own
const CONDITION_LISTS = { label: "tagsAny", deviceRole: "deviceRolesAny", vmRole: "vmRolesAny", platform: "platformsAny" };
export const MATCH_TYPES = [...Object.keys(CONDITION_LISTS), "nameIncludes", "customField"];

export const newRule = () => ({ id: `rule-${crypto.getRandomValues(new Uint32Array(1))[0]}`, enabled: true, targetType: "any", matchType: "label", matchValue: "",
    customFieldKey: "", customFieldValue: "", protocol: "ssh", port: String(protocolPort("ssh")) });

const fromServerRule = (rule) => {
    const listType = Object.keys(CONDITION_LISTS).find(type => rule[CONDITION_LISTS[type]]?.length);
    const protocol = rule.action?.protocol || "ssh";
    return {
        ...newRule(), id: rule.id, enabled: rule.enabled !== false, targetType: rule.targetType || "any",
        ...(rule.customFieldKey || rule.customFieldValue
            ? { matchType: "customField", customFieldKey: rule.customFieldKey || "", customFieldValue: rule.customFieldValue || "" }
            : listType ? { matchType: listType, matchValue: arrayToCsv(rule[CONDITION_LISTS[listType]]) }
                : rule.nameIncludes ? { matchType: "nameIncludes", matchValue: rule.nameIncludes } : {}),
        protocol, port: String(rule.action?.port || protocolPort(protocol)),
    };
};

const hasCondition = rule => rule.matchType === "customField"
    ? Boolean(rule.customFieldKey.trim() && rule.customFieldValue.trim()) : csvToArray(rule.matchValue).length > 0;

const toServerRule = (rule) => ({
    id: rule.id, enabled: rule.enabled, targetType: rule.targetType,
    ...Object.fromEntries(Object.entries(CONDITION_LISTS).map(([type, list]) => [list, rule.matchType === type ? csvToArray(rule.matchValue) : []])),
    nameIncludes: rule.matchType === "nameIncludes" ? rule.matchValue.trim() : "",
    customFieldKey: rule.matchType === "customField" ? rule.customFieldKey.trim() : "",
    customFieldValue: rule.matchType === "customField" ? rule.customFieldValue.trim() : "",
    action: action(rule.protocol, rule.port),
});

export const emptyForm = {
    name: "", ip: "", port: "8006", username: "", password: "",
    apiUrl: "", apiToken: "", verifyTls: true, syncIntervalMinutes: "15", ...Object.fromEntries(LIST_FIELDS.map(key => [key, ""])),
    defaultProtocol: "ssh", defaultPort: String(protocolPort("ssh")), rules: [],
};

export const toForm = (integration) => integration.type === "netbox" ? {
    ...emptyForm, name: integration.name, apiUrl: integration.apiUrl || "", apiToken: SECRET_UNCHANGED, verifyTls: integration.verifyTls !== false,
    syncIntervalMinutes: String(integration.syncIntervalMinutes || 15), ...Object.fromEntries(LIST_FIELDS.map(key => [key, arrayToCsv(integration[key])])),
    defaultProtocol: integration.defaultAction?.protocol || "ssh",
    defaultPort: String(integration.defaultAction?.port || protocolPort(integration.defaultAction?.protocol)),
    rules: (integration.protocolRules || []).map(fromServerRule).filter(hasCondition),
} : {
    ...emptyForm, name: integration.name, ip: integration.ip || "", port: String(integration.port || "8006"), username: integration.username || "", password: SECRET_UNCHANGED,
};

export const toPayload = (type, form) => type === "netbox" ? {
    type, name: form.name, apiUrl: form.apiUrl, ...(form.apiToken !== SECRET_UNCHANGED && { apiToken: form.apiToken }), verifyTls: form.verifyTls,
    syncIntervalMinutes: Number(form.syncIntervalMinutes) || 15, ...Object.fromEntries(LIST_FIELDS.map(key => [key, csvToArray(form[key])])),
    defaultAction: action(form.defaultProtocol, form.defaultPort), protocolRules: form.rules.filter(hasCondition).map(toServerRule),
} : {
    type, name: form.name, ip: form.ip, port: form.port, username: form.username, ...(form.password !== SECRET_UNCHANGED && { password: form.password }),
};
