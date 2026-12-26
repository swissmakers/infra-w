import { useCallback, useEffect, useState, useContext } from "react";
import { getRequest, postRequest, deleteRequest, saveDownload } from "@/common/utils/RequestUtil.js";
import Icon from "@mdi/react";
import { mdiChevronRight, mdiDeleteOutline, mdiDownload, mdiLogout, mdiPencilOutline, mdiPlus } from "@mdi/js";
import Button from "@/common/components/Button";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import RowMenu from "@/common/components/RowMenu";
import TabSwitcher from "@/common/components/TabSwitcher";
import OrganizationDialog from "./components/OrganizationDialog";
import InviteMemberDialog from "./components/InviteMemberDialog";
import MemberList from "./components/MemberList";
import OrganizationAuditSettings from "./components/OrganizationAuditSettings";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import { SettingsSection } from "@/pages/Settings/components/SettingsLayout.jsx";
import { useTranslation } from "react-i18next";
import "./styles.sass";
import { useToast, ServerContext, UserContext, useOrganizations } from "@/common/contexts";

export const Organizations = () => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    const { loadServers } = useContext(ServerContext);
    const isAdmin = useContext(UserContext).user?.role === "admin";

    const { organizations, failed, loadOrganizations } = useOrganizations();
    const [pendingInvitations, setPendingInvitations] = useState([]);
    const [createDialogOpen, setCreateDialogOpen] = useState(false);
    const [editOrganization, setEditOrganization] = useState(null);
    const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
    const [selectedOrganization, setSelectedOrganization] = useState(null);
    const [expandedOrgId, setExpandedOrgId] = useState(null);
    // members of each opened organization, null when they could not be loaded
    const [membersByOrgId, setMembersByOrgId] = useState({});
    // the organization to delete or, for members, to leave
    const [pendingOrganization, setPendingOrganization] = useState(null);
    const [activeTab, setActiveTab] = useState({});
    const text = (key, values) => t(`settings.organizations.${key}`, values);

    // organization changes also change the inventory tree
    const fetchOrganizations = useCallback(() => loadOrganizations().then(() => loadServers()), [loadOrganizations, loadServers]);

    const fetchPendingInvitations = () => getRequest("organizations/invitations/pending")
        .then(invites => setPendingInvitations(invites))
        .catch(() => setPendingInvitations([]));

    const fetchMembers = orgId => getRequest(`organizations/${orgId}/members`)
        .then(members => setMembersByOrgId(prev => ({ ...prev, [orgId]: members })))
        .catch(() => setMembersByOrgId(prev => ({ ...prev, [orgId]: null })));

    useEffect(() => {
        fetchOrganizations();
        fetchPendingInvitations();
    }, [fetchOrganizations]);

    const handleInvitationResponse = (organizationId, accept) => postRequest(`organizations/invitations/${organizationId}/respond`, { accept }).then(() => {
        sendToast("Success", text(accept ? "invitationAccepted" : "invitationDeclined"));
        fetchPendingInvitations();
        if (accept) fetchOrganizations();
    }).catch(error => showError(error, text("invitationFailed")));

    const handleOrgClick = async (org) => {
        if (expandedOrgId === org.id) {
            setExpandedOrgId(null);
            setActiveTab(prev => ({ ...prev, [org.id]: "members" }));
        } else {
            setExpandedOrgId(org.id);
            setActiveTab(prev => ({ ...prev, [org.id]: prev[org.id] || "members" }));
            if (!membersByOrgId[org.id]) await fetchMembers(org.id);
        }
    };

    const handleInviteMember = (org) => {
        setSelectedOrganization(org);
        setInviteDialogOpen(true);
    };

    const isOwner = org => org?.role === "owner";

    const deleteOrLeave = () => {
        const org = pendingOrganization;
        const request = isOwner(org) ? deleteRequest(`organizations/${org.id}`) : postRequest(`organizations/${org.id}/leave`);
        return request.then(() => {
            sendToast("Success", text(isOwner(org) ? "deleted" : "left", { name: org.name }));
            setExpandedOrgId(null);
            fetchOrganizations();
        }).catch(error => showError(error, text(isOwner(org) ? "deleteFailed" : "leaveFailed")));
    };

    const exportAudit = org => saveDownload(`organizations/${org.id}/audit/export`, `infra-w-audit-organization-${org.id}.csv`)
        .catch(error => showError(error, t("audit.export.failed")));

    const renderMembers = org => membersByOrgId[org.id] === null ? <LoadFailed text={text("membersLoadFailed")} onRetry={() => fetchMembers(org.id)} />
        : membersByOrgId[org.id] && <MemberList members={membersByOrgId[org.id]} organizationId={org.id} myRole={org.role}
            refreshMembers={() => fetchMembers(org.id)} refreshOrganizations={fetchOrganizations} />;

    const renderOrganization = (org) => {
        const expanded = expandedOrgId === org.id;
        const tab = activeTab[org.id] || "members";
        const manages = isOwner(org) || org.role === "manager";
        return <div key={org.id} className="org-item">
            <div className="org-row">
                <button type="button" className="org-toggle" aria-expanded={expanded} onClick={() => handleOrgClick(org)}>
                    <Icon path={mdiChevronRight} size={0.8} />
                    <span className="org-row-text">
                        <strong className="org-row-title">{org.name}</strong>
                        {org.description && <span className="org-row-meta">{org.description}</span>}
                    </span>
                </button>
                {manages && <Button type="secondary" text={text("invite")} onClick={() => handleInviteMember(org)} />}
                <RowMenu name={org.name} items={[
                    manages && { label: t("common.actions.edit"), icon: mdiPencilOutline, onClick: () => setEditOrganization(org) },
                    isOwner(org) && { label: text("exportAudit"), icon: mdiDownload, onClick: () => exportAudit(org) },
                    { label: isOwner(org) ? t("common.actions.delete") : text("leave"), icon: isOwner(org) ? mdiDeleteOutline : mdiLogout, danger: true,
                        onClick: () => setPendingOrganization(org) },
                ]} />
            </div>
            {expanded && <div className="org-detail">
                {isAdmin && <TabSwitcher activeTab={tab} label={org.name} onTabChange={tabKey => setActiveTab(prev => ({ ...prev, [org.id]: tabKey }))}
                    tabs={[{ key: "members", label: text("members") }, { key: "audit", label: text("auditSettings") }]} />}
                {tab === "members" && renderMembers(org)}
                {tab === "audit" && isAdmin && <OrganizationAuditSettings organizationId={org.id} />}
            </div>}
        </div>;
    };

    const pendingKey = isOwner(pendingOrganization) ? "delete" : "leave";

    return <div className="organizations-page">
        <SettingsSection actions={<Button text={text("createOrganization")} icon={mdiPlus} onClick={() => setCreateDialogOpen(true)} />}>
            {failed ? <LoadFailed text={text("loadFailed")} onRetry={fetchOrganizations} />
                : organizations.length === 0 ? <ListEmpty title={text("empty")} text={text("emptyHint")} />
                    : organizations.map(renderOrganization)}
        </SettingsSection>

        {pendingInvitations.length > 0 && <SettingsSection title={text("pendingInvitations")}>
            {pendingInvitations.map((invite) => <div key={invite.id} className="org-row org-invitation">
                <span className="org-row-text">
                    <strong className="org-row-title">{invite.organization.name}</strong>
                    <span className="org-row-meta">{text("invitedBy", { name: invite.invitedBy.name })}</span>
                </span>
                <Button type="secondary" text={text("declineInvitation")} onClick={() => handleInvitationResponse(invite.organization.id, false)} />
                <Button text={text("acceptInvitation")} onClick={() => handleInvitationResponse(invite.organization.id, true)} />
            </div>)}
        </SettingsSection>}

        <OrganizationDialog open={createDialogOpen || editOrganization !== null} organization={editOrganization} refreshOrganizations={fetchOrganizations}
            onClose={() => { setCreateDialogOpen(false); setEditOrganization(null); }} />

        {selectedOrganization && <InviteMemberDialog open={inviteDialogOpen} onClose={() => setInviteDialogOpen(false)} organization={selectedOrganization}
            refreshMembers={() => fetchMembers(selectedOrganization.id)} />}

        <ActionConfirmDialog open={pendingOrganization !== null} setOpen={open => !open && setPendingOrganization(null)} onConfirm={deleteOrLeave} danger={pendingKey === "delete"}
            title={text(`${pendingKey}Title`, { name: pendingOrganization?.name })} text={text(`${pendingKey}Confirm`)} action={text(`${pendingKey}Action`)} />
    </div>;
};
