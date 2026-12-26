import { useState } from "react";
import { missingFields } from "@/common/utils/missingFields.js";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame, DialogRow } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";
import ToggleSwitch from "@/common/components/ToggleSwitch";
import { patchRequest, postRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { serverText } from "@/common/utils/serverMessages.js";
import { createLdapPreset } from "@/common/utils/ldapPresets.js";
import { useOrganizations } from "@/common/contexts";
import "./styles.sass";

// the server never returns the password, this placeholder keeps the stored one
const PASSWORD_UNCHANGED = "********";
const PRESET_OPTIONS = [{ value: "freeipa", label: "FreeIPA" }, { value: "ad", label: "Microsoft Active Directory" }];

const defaults = {
    name: "", host: "", port: "636", bindDN: "", bindPassword: "", baseDN: "",
    userSearchFilter: "(uid={{username}})", useTLS: true, usernameAttr: "uid",
    emailAttr: "mail", firstNameAttr: "givenName", lastNameAttr: "sn",
    organizationIds: [], adminGroupDNsText: "", groupSearchBaseDN: "", groupSearchFilter: "(member={{dn}})",
    groupNameAttribute: "cn", groupMemberAttribute: "member", connectionTimeoutMs: "10000", searchTimeoutMs: "10000",
};

const toForm = (provider) => provider ? {
    name: provider.name, host: provider.host, port: String(provider.port), bindDN: provider.bindDN,
    bindPassword: PASSWORD_UNCHANGED, baseDN: provider.baseDN, userSearchFilter: provider.userSearchFilter,
    useTLS: Boolean(provider.useTLS), usernameAttr: provider.usernameAttribute,
    emailAttr: provider.emailAttribute || "mail",
    firstNameAttr: provider.firstNameAttribute, lastNameAttr: provider.lastNameAttribute,
    organizationIds: provider.organizationIds || [],
    adminGroupDNsText: Array.isArray(provider.adminGroupDNs) ? provider.adminGroupDNs.join("\n") : "",
    groupSearchBaseDN: provider.groupSearchBaseDN || "",
    groupSearchFilter: provider.groupSearchFilter || "(member={{dn}})",
    groupNameAttribute: provider.groupNameAttribute || "cn",
    groupMemberAttribute: provider.groupMemberAttribute || "member",
    connectionTimeoutMs: String(provider.connectionTimeoutMs || 10000),
    searchTimeoutMs: String(provider.searchTimeoutMs || 10000),
} : defaults;

const toPayload = (form) => ({
    name: form.name, host: form.host, port: parseInt(form.port), bindDN: form.bindDN, baseDN: form.baseDN,
    userSearchFilter: form.userSearchFilter, useTLS: form.useTLS, usernameAttribute: form.usernameAttr,
    emailAttribute: form.emailAttr, firstNameAttribute: form.firstNameAttr, lastNameAttribute: form.lastNameAttr,
    organizationIds: form.organizationIds.map(Number).filter(Number.isInteger),
    adminGroupDNs: form.adminGroupDNsText.split("\n").map(line => line.trim()).filter(Boolean),
    groupSearchBaseDN: form.groupSearchBaseDN || null,
    groupSearchFilter: form.groupSearchFilter,
    groupNameAttribute: form.groupNameAttribute,
    groupMemberAttribute: form.groupMemberAttribute,
    connectionTimeoutMs: parseInt(form.connectionTimeoutMs || "10000"),
    searchTimeoutMs: parseInt(form.searchTimeoutMs || "10000"),
    ...(form.bindPassword !== PASSWORD_UNCHANGED && { bindPassword: form.bindPassword }),
});

const TestResult = ({ result }) => {
    const { t } = useTranslation();
    const resultText = (key, values) => t(`settings.authentication.ldapDialog.result.${key}`, values);
    const { diagnostics, users } = result;
    const probe = diagnostics?.searchProbe;
    const rows = diagnostics ? [
        ["server", `${diagnostics.host}:${diagnostics.port}`],
        ["tls", resultText(diagnostics.useTLS ? "on" : "off")],
        ["bindDN", diagnostics.bindDN],
        ["baseDN", diagnostics.baseDN],
        ["search", probe?.attempted ? resultText(probe.success ? "searchWorks" : "searchFailed", { count: probe.sampleCount ?? 0 }) : resultText("searchNotRun")],
        ["duration", diagnostics.durationMs !== undefined && `${diagnostics.durationMs} ms`],
    ].filter(([, value]) => value) : [];

    const userList = (title, list, empty, describe) => <section>
        <h3>{resultText(title, { count: list.length })}</h3>
        {list.length ? <ul>{list.map(user => <li key={user.dn}><strong>{user.username || "-"}</strong> {describe(user)}</li>)}</ul> : <p>{resultText(empty)}</p>}
    </section>;

    return <div className="ldap-test-results">
        <p className={result.success ? "success" : "failed"} role="status">{result.success ? resultText(users ? "usersRead" : "connectionWorks") : serverText(t, result.message) || resultText("connectionFailed")}</p>
        {probe?.error && <p className="failed">{serverText(t, probe.error)}</p>}
        {rows.length > 0 && <dl className="value-list">{rows.map(([key, value]) => <div key={key}><dt>{resultText(key)}</dt><dd>{value}</dd></div>)}</dl>}
        {users && <>
            {userList("users", users, "noUsers", user => `${[user.firstName, user.lastName].filter(Boolean).join(" ")} · ${user.dn}`)}
            {userList("administrators", result.adminCandidates || [], "noAdministrators", user => user.matchedAdminTarget && `· ${user.matchedAdminTarget}`)}
        </>}
    </div>;
};

export const LDAPProviderDialog = ({ open, onClose, provider, onSave }) => {
    const { t } = useTranslation();
    const { organizations } = useOrganizations();
    const [form, setForm] = useState(() => toForm(provider));
    const [page, setPage] = useState("directory");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(null);
    const [result, setResult] = useState(null);
    const [preset, setPreset] = useState("freeipa");
    const [domain, setDomain] = useState("");
    const text = (key, values) => t(`settings.authentication.ldapDialog.${key}`, values);

    const [formSource, setFormSource] = useState({ provider, open });
    if (formSource.provider !== provider || formSource.open !== open) {
        setFormSource({ provider, open });
        setForm(toForm(provider));
        setPage("directory");
        setError("");
        setResult(null);
        setDomain("");
    }

    const set = (key) => (value) => { setError(""); setForm(prev => ({ ...prev, [key]: value })); };

    const applyPreset = () => {
        try {
            setForm(prev => ({ ...prev, ...createLdapPreset(preset, domain) }));
            setError("");
        } catch { setError(text("preset.invalidDomain")); }
    };

    const connectionFields = [[text("fields.server"), form.host], [text("fields.bindDN"), form.bindDN], [text("fields.baseDN"), form.baseDN]];

    const run = async (action, required, request) => {
        const names = missingFields(required);
        if (names) return setError(t("common.missing", { names }));
        setBusy(action);
        setError("");
        try {
            await request();
        } catch (requestError) {
            setError(requestError.message || text(action === "save" ? "saveFailed" : "result.connectionFailed"));
        } finally {
            setBusy(null);
        }
    };

    const showResult = (response) => {
        setResult(response);
        setPage("result");
    };

    const save = () => run("save", [[text("fields.name"), form.name], ...connectionFields], async () => {
        const data = toPayload(form);
        if (provider) await patchRequest(`auth/providers/admin/ldap/${provider.id}`, data);
        else await putRequest("auth/providers/admin/ldap", { ...data, enabled: false });
        onSave();
        onClose();
    });
    const testConnection = () => run("connection", connectionFields, async () => showResult(await postRequest("auth/providers/admin/ldap/test",
        { ...toPayload(form), ...(provider && { existingProviderId: provider.id }) })));
    // reads with the stored settings, not with the ones in the form
    const testUsers = () => run("users", [], async () => showResult(await postRequest(`auth/providers/admin/ldap/${provider.id}/test-users`, { limit: 100 })));

    const field = (key, { hint, ...props } = {}) => <DialogRow key={key} label={text(`fields.${key}`)} hint={hint && text(`fields.${key}Hint`)} htmlFor={`ldap-${key}`}>
        <IconInput id={`ldap-${key}`} value={form[key]} setValue={set(key)} {...props} />
    </DialogRow>;

    const pages = ["directory", "users", "groups", "advanced", ...(result ? ["result"] : [])].map(key => ({ key, label: text(`pages.${key}`) }));

    return <DialogProvider open={open} onClose={onClose} isDirty={() => JSON.stringify(form) !== JSON.stringify(toForm(provider))}>
        <DialogFrame title={provider ? t("common.editName", { name: provider.name }) : text("add")} hint={!provider && text("activation")}
            pages={pages} page={page} onPage={setPage} error={error} submitText={provider ? t("common.actions.save") : text("add")} busy={busy === "save"}
            onCancel={onClose} onSubmit={save} extra={<>
                <Button type="secondary" text={t("common.actions.testConnection")} onClick={testConnection} busy={busy === "connection"} disabled={Boolean(busy)} />
                {provider && <Button type="secondary" text={text("testUsers")} onClick={testUsers} busy={busy === "users"} disabled={Boolean(busy)} />}
            </>}>
            {page === "directory" && <>
                {!provider && <DialogRow layout="wide" label={text("preset.title")} hint={text("preset.description")} htmlFor="ldap-preset">
                    <SelectBox id="ldap-preset" options={PRESET_OPTIONS} selected={preset} setSelected={setPreset} />
                    <IconInput value={domain} setValue={setDomain} placeholder="corp.example.com" aria-label={text("preset.domain")} />
                    <Button type="secondary" text={text("preset.apply")} onClick={applyPreset} />
                </DialogRow>}
                {field("name", { hint: true })}
                <DialogRow label={text("fields.server")} htmlFor="ldap-host">
                    <IconInput id="ldap-host" value={form.host} setValue={set("host")} placeholder="ldap.example.com" />
                    <div className="short"><IconInput inputMode="numeric" aria-label={t("common.labels.port")} value={form.port} setValue={set("port")} /></div>
                </DialogRow>
                <DialogRow layout="toggle" label={text("fields.useTLS")} hint={text("fields.useTLSHint")} htmlFor="ldap-tls">
                    <ToggleSwitch id="ldap-tls" checked={form.useTLS} onChange={set("useTLS")} />
                </DialogRow>
                {field("bindDN", { hint: true, placeholder: "cn=reader,dc=example,dc=com" })}
                {field("bindPassword", { type: "password", autoComplete: "new-password" })}
            </>}
            {page === "users" && <>
                {field("baseDN", { hint: true, placeholder: "dc=example,dc=com" })}
                {field("userSearchFilter", { hint: true })}
                {["usernameAttr", "emailAttr", "firstNameAttr", "lastNameAttr"].map(key => field(key))}
            </>}
            {page === "groups" && <>
                <DialogRow label={text("fields.organizations")} hint={text("fields.organizationsHint")} htmlFor="ldap-organizations">
                    <SelectBox id="ldap-organizations" multiple searchable options={organizations.map(org => ({ value: org.id, label: org.name }))}
                        selected={form.organizationIds} setSelected={set("organizationIds")} placeholder={text("fields.noOrganization")} />
                </DialogRow>
                <DialogRow layout="wide" label={text("fields.adminGroupDNs")} hint={text("fields.adminGroupDNsHint")} htmlFor="ldap-admin-groups">
                    <textarea id="ldap-admin-groups" rows={3} value={form.adminGroupDNsText} placeholder="cn=admins,ou=groups,dc=example,dc=com"
                        onChange={event => set("adminGroupDNsText")(event.target.value)} />
                </DialogRow>
                {field("groupSearchBaseDN", { hint: true })}
                {field("groupSearchFilter", { hint: true })}
                {field("groupNameAttribute")}
                {field("groupMemberAttribute")}
            </>}
            {page === "advanced" && ["connectionTimeoutMs", "searchTimeoutMs"].map(key => field(key, { hint: true, inputMode: "numeric" }))}
            {page === "result" && <TestResult result={result} />}
        </DialogFrame>
    </DialogProvider>;
};
