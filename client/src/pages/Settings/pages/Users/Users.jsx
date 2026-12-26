import "./styles.sass";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { mdiAccountOutline, mdiDeleteOutline, mdiKeyOutline, mdiLockOpenVariantOutline, mdiLockOutline, mdiLogin, mdiMagnify, mdiPlus,
    mdiShieldAccountOutline, mdiShieldRefreshOutline } from "@mdi/js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import PaginatedTable from "@/common/components/PaginatedTable";
import RowMenu from "@/common/components/RowMenu";
import { getRequest, deleteRequest, patchRequest, postRequest } from "@/common/utils/RequestUtil.js";
import PasswordChange from "@/pages/Settings/pages/Account/dialogs/PasswordChange";
import { SettingsSection } from "@/pages/Settings/components/SettingsLayout.jsx";
import { DeviceListItem } from "@/pages/Settings/components/DeviceListItem.jsx";
import { ApiTokenListItem } from "@/pages/Settings/components/ApiTokenListItem.jsx";
import { UserContext, useToast } from "@/common/contexts";
import CreateUserDialog from "./components/CreateUserDialog";

const ITEMS_PER_PAGE = 25;
const fullName = (account) => [account?.firstName, account?.lastName].filter(Boolean).join(" ") || account?.username || "";

// a list below the user table that loads on its own
const useList = (path) => {
    const [items, setItems] = useState(null);
    const [failed, setFailed] = useState(false);
    const load = useCallback(() => getRequest(path).then(loaded => { setItems(loaded); setFailed(false); }).catch(() => setFailed(true)), [path]);
    useEffect(() => { load(); }, [load]);
    return { items, failed, load };
};

export const Users = () => {
    const { t } = useTranslation();
    const { user, overrideToken } = useContext(UserContext);
    const { sendToast, showError } = useToast();
    const navigate = useNavigate();
    const [users, setUsers] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [currentPage, setCurrentPage] = useState(1);
    const sessions = useList("users/sessions");
    const tokens = useList("users/tokens");
    const { load: loadSessions } = sessions, { load: loadTokens } = tokens;
    const [createOpen, setCreateOpen] = useState(false);
    const [passwordAccount, setPasswordAccount] = useState(null);
    // what the open confirmation says and does: title, text, action, danger, run
    const [pending, setPending] = useState(null);
    const text = useCallback((key, values) => t(`settings.users.${key}`, values), [t]);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchQuery);
            setCurrentPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const [listQuery, setListQuery] = useState({ currentPage, debouncedSearch });
    if (listQuery.currentPage !== currentPage || listQuery.debouncedSearch !== debouncedSearch) {
        setListQuery({ currentPage, debouncedSearch });
        setLoading(true);
    }

    const fetchUsers = useCallback(() => {
        const params = new URLSearchParams({ limit: ITEMS_PER_PAGE, offset: (currentPage - 1) * ITEMS_PER_PAGE });
        if (debouncedSearch) params.set("search", debouncedSearch);
        return getRequest(`users/list?${params}`).then((response) => {
            setUsers(response.users || []);
            setTotal(response.total || 0);
            setFailed(false);
        }).catch(() => setFailed(true)).finally(() => setLoading(false));
    }, [currentPage, debouncedSearch]);

    useEffect(() => { fetchUsers(); }, [fetchUsers]);

    const loadUsers = () => {
        setLoading(true);
        return fetchUsers();
    };

    const loginAsUser = (account) => postRequest(`users/${account.id}/login`).then((response) => {
        overrideToken(response.token);
        navigate("/servers");
    }).catch(showError);

    const revokeSession = (session) => deleteRequest(`users/sessions/${session.id}`).then(() => {
        sendToast("Success", text("sessions.signedOut"));
        return loadSessions();
    }).catch(showError);

    const menuItems = (account) => {
        const name = fullName(account);
        const ask = (key, run, options) => setPending({ title: text(`confirm.${key}Title`, { name }), text: text(`confirm.${key}`), action: text(`actions.${key}`), run, ...options });
        const change = (key, request, options) => ask(key, () => request().then(() => {
            sendToast("Success", text(`messages.${key}`, { name }));
            return Promise.all([loadUsers(), loadSessions(), loadTokens()]);
        }).catch(showError), options);
        const item = (key, icon, onClick, options) => ({ label: text(`actions.${key}`), icon, onClick, ...options });
        const self = account.id === user?.id;
        const isAdmin = account.role === "admin";
        const lockKey = account.disabled ? "unlock" : "lock";
        const roleKey = isAdmin ? "demote" : "promote";

        return [
            !account.authProviderType && item("setPassword", mdiKeyOutline, () => setPasswordAccount({ id: account.id, name })),
            !self && item(roleKey, isAdmin ? mdiAccountOutline : mdiShieldAccountOutline,
                () => change(roleKey, () => patchRequest(`users/${account.id}/role`, { role: isAdmin ? "user" : "admin" }))),
            !self && (account.totpEnabled || account.passkeys > 0) && item("resetTwoFactor", mdiShieldRefreshOutline,
                () => change("resetTwoFactor", () => deleteRequest(`users/${account.id}/second-factor`))),
            !self && item(lockKey, account.disabled ? mdiLockOpenVariantOutline : mdiLockOutline,
                () => change(lockKey, () => patchRequest(`users/${account.id}/lock`, { locked: !account.disabled }))),
            !self && !account.disabled && item("signInAs", mdiLogin, () => ask("signInAs", () => loginAsUser(account))),
            !self && item("delete", mdiDeleteOutline, () => change("delete", () => deleteRequest(`users/${account.id}`), { danger: true }), { danger: true }),
        ];
    };

    const twoFactor = (account) => account.totpEnabled ? text("twoFactorOn") : account.passkeys ? text("passkeys", { count: account.passkeys }) : text("twoFactorOff");

    const columns = [
        { key: "user", label: text("table.user"), render: account => <div className="user-cell">
            <span className="name">
                {account.firstName} {account.lastName}
                {account.disabled && <span className="settings-status error">{text("locked")}</span>}
            </span>
            <span className="username">@{account.username}</span>
        </div> },
        { key: "role", label: text("table.role"), mobileLabel: text("table.role"), render: account => text(account.role === "admin" ? "roles.admin" : "roles.user") },
        { key: "totp", label: text("table.twoFactor"), mobileLabel: text("table.twoFactor"), render: twoFactor },
        { key: "actions", label: "", className: "actions-cell", render: account => <RowMenu name={fullName(account)} items={menuItems(account)} /> },
    ];

    const pagination = useMemo(() => ({ total, currentPage, itemsPerPage: ITEMS_PER_PAGE }), [total, currentPage]);

    const revokeToken = (token) => setPending({ title: t("settings.apiTokens.revokeTitle", { name: token.name }), text: t("settings.apiTokens.revokeConfirm"),
        action: t("settings.apiTokens.revoke"), danger: true, run: () => deleteRequest(`users/tokens/${token.id}`).then(loadTokens).catch(showError) });

    return <div className="users-page">
        <CreateUserDialog open={createOpen} onClose={() => setCreateOpen(false)} loadUsers={loadUsers} />
        <PasswordChange open={passwordAccount !== null} onClose={() => setPasswordAccount(null)} account={passwordAccount} />
        <ActionConfirmDialog open={pending !== null} setOpen={open => !open && setPending(null)} onConfirm={() => pending.run()}
            title={pending?.title} text={pending?.text} action={pending?.action} danger={pending?.danger} />

        <div className="users-toolbar">
            <div className="users-search">
                <IconInput icon={mdiMagnify} placeholder={text("searchPlaceholder")} aria-label={text("searchPlaceholder")} value={searchQuery} setValue={setSearchQuery} />
            </div>
            <span className="users-count">{!failed && !loading && text("count", { count: total })}</span>
            <Button onClick={() => setCreateOpen(true)} text={text("createNewUser")} icon={mdiPlus} />
        </div>

        {failed ? <LoadFailed text={text("loadFailed")} onRetry={loadUsers} />
            : <PaginatedTable data={users} columns={columns} columnTemplate="minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) 40px" pagination={pagination}
                onPageChange={setCurrentPage} getRowKey={account => account.id} loading={loading}
                emptyState={{ title: text("noMatch"), text: debouncedSearch ? text("noMatchHint") : undefined }} />}

        <SettingsSection title={text("sessions.title")} description={text("sessions.description")}>
            {sessions.failed ? <LoadFailed text={text("sessions.loadFailed")} onRetry={loadSessions} />
                : sessions.items?.length === 0 ? <ListEmpty title={text("sessions.empty")} />
                    : sessions.items?.map(session => <DeviceListItem key={session.id} session={session}
                        owner={fullName(session.account) || text("sessions.deletedAccount")}
                        badge={session.current && <span className="settings-status positive">{t("settings.sessions.currentSession")}</span>}
                        meta={session.impersonator && text("sessions.openedBy", { name: fullName(session.impersonator) })}
                        actions={!session.current && <Button type="secondary" text={t("settings.sessions.signOut")} onClick={() => revokeSession(session)} />} />)}
        </SettingsSection>

        <SettingsSection title={text("tokens.title")} description={text("tokens.description")}>
            {tokens.failed ? <LoadFailed text={text("tokens.loadFailed")} onRetry={loadTokens} />
                : tokens.items?.length === 0 ? <ListEmpty title={text("tokens.empty")} />
                    : tokens.items?.map(token => <ApiTokenListItem key={token.id} token={token} owner={fullName(token.account) || text("sessions.deletedAccount")}
                        actions={<Button type="secondary" text={t("settings.apiTokens.revoke")} onClick={() => revokeToken(token)} />} />)}
        </SettingsSection>
    </div>;
};
