import { mdiAccountCircleOutline, mdiFileUploadOutline, mdiLockOutline, mdiPlus, mdiTrashCan, mdiLinkOff, mdiLink, mdiAccountGroup, mdiAccount, mdiArrowRight } from "@mdi/js";
import Input from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";
import { useCallback, useContext, useEffect, useState } from "react";
import Icon from "@mdi/react";
import Button from "@/common/components/Button";
import { useTranslation } from "react-i18next";
import { IdentityContext, useOrganizations } from "@/common/contexts";

const Identity = ({ identity, onUpdate, onDelete, onMoveToOrg, isOrgContext, orgId, allowedAuthTypes, readOnly = false }) => {
    const { t } = useTranslation();
    const isNew = !identity.id || String(identity.id).startsWith("new-");
    const isOrg = identity.scope === 'organization';
    const normalizeAuthType = (value) => (value === "ssh" ? "ssh" : "password");
    const [name, setName] = useState(identity.name || "");
    const [username, setUsername] = useState(identity.username || "");
    const [authType, setAuthType] = useState(normalizeAuthType(identity.authType || identity.type || (allowedAuthTypes?.[0] || "password")));
    const [password, setPassword] = useState(identity.password || "");
    const [sshKey, setSshKey] = useState(identity.sshKey || null);
    const [passphrase, setPassphrase] = useState(identity.passphrase || "");
    const [pwTouched, setPwTouched] = useState(false);
    const [ppTouched, setPpTouched] = useState(false);

    const allAuthOptions = [
        { label: t("servers.dialog.identities.userPassword"), value: "password" },
        { label: t("servers.dialog.identities.sshKey"), value: "ssh" },
    ];

    const authOptions = allowedAuthTypes 
        ? allAuthOptions.filter(opt => allowedAuthTypes.includes(opt.value))
        : allAuthOptions.filter(opt => ["password", "ssh"].includes(opt.value));

    const readFile = (event) => event.target.files[0]?.text().then(setSshKey);

    useEffect(() => {
        if (readOnly) return;
        onUpdate({
            id: identity.id, name, username, authType, scope: identity.scope, organizationId: identity.organizationId,
            ...(authType === "password"
                ? { password, passwordTouched: pwTouched || isNew || password !== "" }
                : { sshKey, passphrase, passphraseTouched: ppTouched || isNew || passphrase !== "" }),
        });
    }, [name, username, authType, password, sshKey, passphrase, identity.id, identity.scope, identity.organizationId, pwTouched, ppTouched, isNew, onUpdate, readOnly]);

    const showUsername = true;

    if (readOnly) return (
        <div className="identity identity-organization">
            <div className="identity-header">
                <div className="identity-scope-icon"><Icon path={mdiAccountGroup} size={0.8} /></div>
                <div className="available-identity-info">
                    <div className="available-identity-name">{identity.name}</div>
                    <div className="available-identity-username">{identity.username || "-"} · {getAuthTypeLabel(authType, t)}</div>
                </div>
                <button className="unlink-identity-btn" onClick={() => onDelete(identity.id)} title={t("servers.dialog.identities.unlinkIdentity")} type="button">
                    <Icon path={mdiLinkOff} size={1} />
                </button>
            </div>
        </div>
    );

    return (
        <div className={`identity identity-${isOrg ? 'organization' : 'personal'}`}>
            <div className="identity-header">
                <div className="identity-scope-icon">
                    <Icon path={isOrg ? mdiAccountGroup : mdiAccount} size={0.8} />
                </div>
                <div className="identity-name-input">
                    <Input icon={mdiAccountCircleOutline} value={name} setValue={setName} placeholder={t("servers.dialog.identities.identityName")} />
                </div>
                {isNew && <span className="new-badge">NEW</span>}
                {!isOrg && !isNew && isOrgContext && orgId && (
                    <button className="move-to-org-btn" onClick={() => onMoveToOrg(identity.id, orgId)} title={t("servers.dialog.identities.moveToOrg")} type="button">
                        <Icon path={mdiArrowRight} size={0.8} /><Icon path={mdiAccountGroup} size={0.8} />
                    </button>
                )}
                <button className="unlink-identity-btn" onClick={() => onDelete(identity.id)} title={t(isNew ? "servers.dialog.identities.removeIdentity" : "servers.dialog.identities.unlinkIdentity")} type="button">
                    <Icon path={isNew ? mdiTrashCan : mdiLinkOff} size={1} />
                </button>
            </div>
            <div className="identity-fields">
                <div className={`identity-row ${!showUsername ? 'single-column' : ''}`}>
                    {showUsername && (
                        <div className="form-group">
                            <label htmlFor={`identity-username-${identity.id}`}>{t("servers.dialog.identities.username")}</label>
                            <Input id={`identity-username-${identity.id}`} icon={mdiAccountCircleOutline} type="text" placeholder={t("servers.dialog.identities.username")} autoComplete="off" value={username} setValue={setUsername} />
                        </div>
                    )}
                    <div className="form-group">
                        <label htmlFor={`identity-auth-${identity.id}`}>{t("servers.dialog.identities.authentication")}</label>
                        <SelectBox id={`identity-auth-${identity.id}`} options={authOptions} selected={authType} setSelected={setAuthType} />
                    </div>
                </div>
                {authType === "password" && (
                    <div className="form-group">
                        <label htmlFor={`identity-password-${identity.id}`}>{t("servers.dialog.identities.passwordField")}</label>
                        <Input icon={mdiLockOutline} type="password" id={`identity-password-${identity.id}`} name="password" placeholder={t("servers.dialog.identities.passwordField")} autoComplete="new-password" value={password} setValue={(v) => { setPassword(v); setPwTouched(true); }} />
                    </div>
                )}
                {authType === "ssh" && (
                    <>
                        <div className="form-group">
                            <label htmlFor={`identity-key-${identity.id}`}>{t("servers.dialog.identities.sshPrivateKey")}</label>
                            <Input icon={mdiFileUploadOutline} type="file" id={`identity-key-${identity.id}`} autoComplete="off" onChange={readFile} />
                        </div>
                        <div className="form-group">
                            <label htmlFor={`identity-passphrase-${identity.id}`}>{t("servers.dialog.identities.passphrase")}</label>
                            <Input icon={mdiLockOutline} type="password" id={`identity-passphrase-${identity.id}`} name="passphrase" placeholder={t("servers.dialog.identities.passphrase")} autoComplete="new-password" value={passphrase} setValue={(v) => { setPassphrase(v); setPpTouched(true); }} />
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

const getAuthTypeLabel = (type, t) => {
    switch (type) {
        case "ssh": return t("servers.dialog.identities.sshKey");
        default: return t("servers.dialog.identities.userPassword");
    }
};

const IdentitySection = ({ title, icon, description, identities, available, onUpdate, onDelete, onMoveToOrg, onLink, onAdd, isOrgContext, orgId, emptyText, t, allowedAuthTypes, readOnly = false }) => (
    <div className="identities-section">
        <div className="identities-header">
            <div className="section-title"><Icon path={icon} size={0.9} /><h3>{title}</h3></div>
            {!readOnly && <Button text={t("servers.dialog.identities.new")} icon={mdiPlus} onClick={onAdd} />}
        </div>
        {(identities.length > 0 || available.length === 0) && <p className="section-description">{description}</p>}
        <div className="identities-list">
            {identities.map((i) => <Identity key={i.id} identity={i} onUpdate={onUpdate} onDelete={onDelete} onMoveToOrg={onMoveToOrg} isOrgContext={isOrgContext} orgId={orgId} allowedAuthTypes={allowedAuthTypes} readOnly={readOnly || i.source === "passbolt"} />)}
            {available.length > 0 && (
                <div className={`available-identities-section ${identities.length === 0 ? 'no-border' : ''}`}>
                    <div className="available-identities-header">
                        <h4>{t("servers.dialog.identities.availableToLink")}</h4>
                        <span className="available-count">{available.length}</span>
                    </div>
                    <div className="available-identities-list">
                        {available.map((i) => (
                            <div key={i.id} className="available-identity" onClick={() => onLink(i.id)}>
                                <div className="available-identity-info">
                                    <div className="available-identity-name"><Icon path={mdiLink} size={0.7} />{i.name}</div>
                                    <div className="available-identity-username">{i.username || "-"}</div>
                                </div>
                                <div className="available-identity-type">{getAuthTypeLabel(i.authType || i.type, t)}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {identities.length === 0 && available.length === 0 && <div className="no-identities-inline"><p>{emptyText}</p></div>}
        </div>
    </div>
);

const IdentityPage = ({ serverIdentities, setIdentityUpdates, identityUpdates, setIdentities, currentOrganizationId, allowedAuthTypes, serverName }) => {
    const { t } = useTranslation();
    const { identities, personalIdentities, getOrganizationIdentities, moveIdentityToOrganization } = useContext(IdentityContext);
    const { organizations } = useOrganizations();
    // members link and unlink shared identities; changing them is for the owner and managers
    const managesOrganization = organizations.find(org => org.id === currentOrganizationId)?.role !== "member";

    const orgIdentities = currentOrganizationId ? getOrganizationIdentities(currentOrganizationId) : [];
    const working = [
        ...serverIdentities.map(id => ({ ...(identities?.find(i => i.id === id) || { id }), ...(identityUpdates[id] || {}) })),
        ...Object.keys(identityUpdates).filter(k => k.startsWith("new-")).map(k => ({ id: k, ...identityUpdates[k] })),
    ];
    const linkedOrg = working.filter(i => i.scope === 'organization');
    const linkedPersonal = working.filter(i => i.scope === 'personal');

    const filterByAllowedAuthTypes = (list) => {
        if (!allowedAuthTypes) return list;
        return list.filter(i => allowedAuthTypes.includes(i.authType || i.type));
    };

    const availableOrg = filterByAllowedAuthTypes(orgIdentities.filter(i => !serverIdentities.includes(i.id)));
    const availablePersonal = filterByAllowedAuthTypes(personalIdentities?.filter(i => !serverIdentities.includes(i.id)) || []);

    const handleUpdate = useCallback((u) => setIdentityUpdates(prev => ({ ...prev, [u.id]: u })), [setIdentityUpdates]);
    const handleDelete = (id) => {
        if (String(id).startsWith("new-")) {
            setIdentityUpdates(prev => { const n = { ...prev }; delete n[id]; return n; });
        } else {
            setIdentities(prev => prev.filter(i => i !== id));
            setIdentityUpdates(prev => { const n = { ...prev }; delete n[id]; return n; });
        }
    };
    const handleLink = (id) => setIdentities(prev => [...prev, id]);
    const handleMove = async (id, orgId) => {
        const result = await moveIdentityToOrganization(id, orgId);
        if (result.success) {
            setIdentityUpdates(prev => ({ ...prev, [id]: { ...prev[id], scope: 'organization', organizationId: orgId } }));
        }
    };
    const defaultAuthType = allowedAuthTypes?.[0] || "password";
    const addNew = (forOrg) => setIdentityUpdates(prev => ({
        ...prev, [`new-${Date.now()}`]: { name: serverName || "", username: "", authType: defaultAuthType, password: "", scope: forOrg ? 'organization' : 'personal', organizationId: forOrg ? currentOrganizationId : null }
    }));

    return (
        <div className="identities">
            {currentOrganizationId && (
                <IdentitySection title={t("servers.dialog.identities.organizationIdentities")} icon={mdiAccountGroup} description={t("servers.dialog.identities.orgDescription")}
                    identities={linkedOrg} available={availableOrg} onUpdate={handleUpdate} onDelete={handleDelete} onMoveToOrg={handleMove} onLink={handleLink} onAdd={() => addNew(true)}
                    isOrgContext={true} orgId={currentOrganizationId} emptyText={t("servers.dialog.identities.noOrgIdentities")} t={t} allowedAuthTypes={allowedAuthTypes}
                    readOnly={!managesOrganization} />
            )}
            <IdentitySection title={t("servers.dialog.identities.personalIdentities")} icon={mdiAccount} description={t("servers.dialog.identities.personalDescription")}
                identities={linkedPersonal} available={availablePersonal} onUpdate={handleUpdate} onDelete={handleDelete} onMoveToOrg={handleMove} onLink={handleLink} onAdd={() => addNew(false)}
                isOrgContext={managesOrganization && !!currentOrganizationId} orgId={currentOrganizationId} emptyText={t("servers.dialog.identities.noPersonalIdentities")} t={t} allowedAuthTypes={allowedAuthTypes} />
        </div>
    );
};

export default IdentityPage;
