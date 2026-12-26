import { useContext, useMemo } from "react";
import { Link, Navigate, NavLink, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Icon from "@mdi/react";
import { mdiChevronLeft, mdiChevronRight } from "@mdi/js";
import { getSettingsUserPages, getSettingsAdminPages } from "@/common/utils/navigation.js";
import Account from "@/pages/Settings/pages/Account";
import Preferences from "@/pages/Settings/pages/Preferences";
import Terminal from "@/pages/Settings/pages/Terminal";
import FileManager from "@/pages/Settings/pages/FileManager";
import Keymaps from "@/pages/Settings/pages/Keymaps";
import Identities from "@/pages/Settings/pages/Identities";
import Sessions from "@/pages/Settings/pages/Sessions";
import Organizations from "@/pages/Settings/pages/Organizations";
import Users from "@/pages/Settings/pages/Users";
import Authentication from "@/pages/Settings/pages/Authentication";
import Monitoring from "@/pages/Settings/pages/Monitoring";
import Backup from "@/pages/Settings/pages/Backup";
import Integrations from "@/pages/Settings/pages/Integrations";
import HostKeys from "@/pages/Settings/pages/HostKeys";
import ApiTokens from "@/pages/Settings/pages/ApiTokens";
import Vault from "@/pages/Settings/pages/Vault";
import Notifications from "@/pages/Settings/pages/Notifications";
import PageHeader from "@/common/components/PageHeader";
import { useIsPhone } from "@/common/hooks/useIsPhone.js";
import { useServerVersion } from "@/common/hooks/useServerVersion.js";
import "./styles.sass";
import { UserContext } from "@/common/contexts";

// the settings route is lazy-loaded, so these pages stay in its chunk
const PAGES = { account: <Account />, preferences: <Preferences />, terminal: <Terminal />, fileManager: <FileManager />,
    keymaps: <Keymaps />, identities: <Identities />, vault: <Vault />, sessions: <Sessions />, apiTokens: <ApiTokens />, organizations: <Organizations />, users: <Users />,
    authentication: <Authentication />, integrations: <Integrations />, monitoring: <Monitoring />, hostKeys: <HostKeys />, notifications: <Notifications />, backup: <Backup /> };

const GROUPS = [
    { key: "account", pages: ["account", "sessions", "identities", "vault", "apiTokens"] },
    { key: "preferences", pages: ["preferences", "terminal", "fileManager", "keymaps"] },
    { key: "access", pages: ["users", "organizations", "authentication"] },
    { key: "infrastructure", pages: ["integrations"] },
    { key: "system", pages: ["monitoring", "notifications", "hostKeys", "backup"] },
];

export default function Settings() {
    const { user } = useContext(UserContext);
    const { section } = useParams();
    const { t } = useTranslation();
    const isPhone = useIsPhone();
    const version = useServerVersion();
    const groups = useMemo(() => {
        const pages = [...getSettingsUserPages(t), ...(user?.role === "admin" ? getSettingsAdminPages(t) : [])];
        return GROUPS.map(group => ({ ...group, pages: group.pages.map(key => pages.find(page => page.key === key)).filter(Boolean) }))
            .filter(group => group.pages.length);
    }, [t, user?.role]);

    // on a phone the list of pages is a page of its own
    if (!section && !isPhone) return <Navigate to="/settings/account" replace />;

    const current = groups.flatMap(group => group.pages).find(page => page.key === section);
    const footer = <div className="settings-navigation-footer">
        {version && <a href={`https://github.com/swissmakers/infra-w/releases/tag/v${version}`} target="_blank" rel="noopener noreferrer"
            title={t("settings.releaseNotes")}>INFRA-W {version}</a>}
        <a href="https://swissmakers.ch" target="_blank" rel="noopener noreferrer">Swissmakers GmbH</a>
    </div>;

    const navigation = <aside className="settings-navigation">
        {isPhone && <h1>{t("common.sidebar.settings")}</h1>}
        <nav aria-label={t("settings.navigation")}>
            {groups.map(group => <div className="settings-nav-group" key={group.key}>
                <h2>{t(`settings.groups.${group.key}`)}</h2>
                {group.pages.map(page => <NavLink key={page.key} to={`/settings/${page.key}`}>
                    <Icon path={page.icon} size={0.9} /><span>{page.title}</span>
                    {isPhone && <Icon path={mdiChevronRight} size={0.8} />}
                </NavLink>)}
            </div>)}
        </nav>
        {footer}
    </aside>;

    return <div className="settings-workspace">
        {(!isPhone || !section) && navigation}
        {section && <main className="settings-document page-document">
            {isPhone && <Link className="settings-back" to="/settings"><Icon path={mdiChevronLeft} size={0.9} />{t("common.sidebar.settings")}</Link>}
            <div className="settings-page">
                <PageHeader title={current?.title || t("settings.unavailablePage")} subtitle={t(`settings.descriptions.${section}`, { defaultValue: "" })} />
                {current ? PAGES[current.key] : <p role="alert">{t("settings.unavailablePageDescription")}</p>}
            </div>
        </main>}
    </div>;
}
