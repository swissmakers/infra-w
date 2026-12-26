import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiAccountArrowRightOutline, mdiPlus } from "@mdi/js";
import Button from "@/common/components/Button";
import CredentialFields from "@/common/components/CredentialFields";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import RowMenu from "@/common/components/RowMenu";
import SelectBox from "@/common/components/SelectBox";
import { IdentityContext, useOrganizations } from "@/common/contexts";
import { omit } from "@/common/utils/omit.js";

const isNew = id => String(id).startsWith("new-");
const authTypeOf = identity => (identity.authType || identity.type) === "ssh" ? "ssh" : "password";

const IdentityForm = ({ identity, onChange, authTypes, canShare }) => {
    const { t } = useTranslation();
    const text = key => t(`servers.dialog.identities.${key}`);
    const id = key => `identity-${key}-${identity.id}`;

    return <div className="dialog-item-form">
        <div className="form-columns">
            <FormField label={t("common.labels.name")} htmlFor={id("name")}>
                <IconInput id={id("name")} autoComplete="off" value={identity.name || ""} setValue={name => onChange({ name })} />
            </FormField>
            {isNew(identity.id) && canShare && <FormField label={text("availableTo")} htmlFor={id("scope")}>
                <SelectBox id={id("scope")} selected={identity.scope} setSelected={scope => onChange({ scope })}
                    options={["organization", "personal"].map(value => ({ value, label: text(`scopes.${value}`) }))} />
            </FormField>}
        </div>
        <CredentialFields id={`identity-${identity.id}`} value={{ ...identity, authType: authTypeOf(identity) }} onChange={onChange} authTypes={authTypes} stored={!isNew(identity.id)} />
    </div>;
};

export const IdentityPage = ({ serverIdentities, setIdentities, identityUpdates, setIdentityUpdates, currentOrganizationId, allowedAuthTypes, serverName }) => {
    const { t } = useTranslation();
    const { identities, personalIdentities, getOrganizationIdentities, moveIdentityToOrganization } = useContext(IdentityContext);
    const { organizations } = useOrganizations();
    const [openId, setOpenId] = useState(null);
    const text = (key, values) => t(`servers.dialog.identities.${key}`, values);
    // members link and unlink shared identities; changing them is for the owner and managers
    const managesOrganization = Boolean(currentOrganizationId) && organizations.find(org => org.id === currentOrganizationId)?.role !== "member";

    const linked = [
        ...serverIdentities.map(id => identities?.find(identity => identity.id === id)).filter(Boolean).map(identity => ({ ...identity, ...identityUpdates[identity.id] })),
        ...Object.entries(identityUpdates).filter(([id]) => isNew(id)).map(([id, identity]) => ({ id, ...identity })),
    ];
    const available = [...(currentOrganizationId ? getOrganizationIdentities(currentOrganizationId) : []), ...(personalIdentities || [])]
        .filter(identity => !serverIdentities.includes(identity.id) && allowedAuthTypes.includes(authTypeOf(identity)));

    const change = (identity, changes) => setIdentityUpdates(prev => ({
        ...prev, [identity.id]: { name: identity.name, username: identity.username, authType: authTypeOf(identity), scope: identity.scope, organizationId: identity.organizationId,
            ...prev[identity.id], ...changes },
    }));

    const remove = ({ id }) => {
        setIdentityUpdates(prev => omit(prev, id));
        if (!isNew(id)) setIdentities(serverIdentities.filter(other => other !== id));
    };

    const add = () => {
        const id = `new-${Date.now()}`;
        setIdentityUpdates(prev => ({ ...prev, [id]: { name: serverName, username: "", authType: allowedAuthTypes[0], password: "",
            scope: managesOrganization ? "organization" : "personal", organizationId: managesOrganization ? currentOrganizationId : null } }));
        setOpenId(id);
    };

    const share = async (identity) => {
        const { success } = await moveIdentityToOrganization(identity.id, currentOrganizationId);
        if (success && identityUpdates[identity.id]) change(identity, { scope: "organization", organizationId: currentOrganizationId });
    };

    const describe = (identity, index) => [
        identity.username || text("noUsername"),
        identity.source === "passbolt" ? "Passbolt" : t(`common.credentials.types.${authTypeOf(identity)}`),
        text(`scopes.${identity.scope === "organization" ? "organization" : "personal"}`),
        index === 0 && linked.length > 1 && text("usedFirst"),
    ].filter(Boolean).join(" · ");

    return <>
        {linked.length === 0 && <p>{text("empty")}</p>}
        {linked.map((identity, index) => {
            const editable = identity.source !== "passbolt" && (identity.scope !== "organization" || managesOrganization);
            const open = editable && openId === identity.id;
            const canShare = managesOrganization && !isNew(identity.id) && identity.scope === "personal";
            return <div className="dialog-item" key={identity.id}>
                <div className="dialog-item-head">
                    <div><strong>{identity.name || text("unnamed")}</strong><p>{describe(identity, index)}</p></div>
                    {editable && <Button type="secondary" text={t(open ? "common.actions.close" : "common.actions.edit")} aria-expanded={open} onClick={() => setOpenId(open ? null : identity.id)} />}
                    <Button type="secondary" text={t("common.actions.remove")} onClick={() => remove(identity)} />
                    <RowMenu name={identity.name} items={[canShare && { label: text("share"), icon: mdiAccountArrowRightOutline, onClick: () => share(identity) }]} />
                </div>
                {open && <IdentityForm identity={identity} authTypes={allowedAuthTypes} canShare={managesOrganization}
                    onChange={changes => change(identity, "scope" in changes ? { ...changes, organizationId: changes.scope === "organization" ? currentOrganizationId : null } : changes)} />}
            </div>;
        })}
        <div className="dialog-add">
            {available.length > 0 && <SelectBox options={[{ value: null, label: text("chooseSaved") }, ...available.map(identity =>
                ({ value: identity.id, label: identity.username ? `${identity.name} (${identity.username})` : identity.name }))]}
                selected={null} setSelected={id => id !== null && setIdentities([...serverIdentities, id])} />}
            <Button type="secondary" icon={mdiPlus} text={text("new")} onClick={add} />
        </div>
    </>;
};
