import { useState } from "react";
import { mdiAccountArrowDownOutline, mdiAccountArrowUpOutline, mdiAccountRemoveOutline, mdiCrownOutline } from "@mdi/js";
import { useTranslation } from "react-i18next";
import { deleteRequest, patchRequest, postRequest } from "@/common/utils/RequestUtil.js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import RowMenu from "@/common/components/RowMenu";
import { useToast } from "@/common/contexts";

const ROLE_RANK = { member: 1, manager: 2, owner: 3 };
export const MemberList = ({ members, organizationId, myRole, refreshMembers, refreshOrganizations }) => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    // the member and what to do: "transfer" or "remove"
    const [pending, setPending] = useState(null);
    const text = (key, values) => t(`settings.organizations.${key}`, values);
    const path = member => `organizations/${organizationId}/members/${member.accountId}`;

    const run = (request, done, failure, after = refreshMembers) => request.then(() => {
        sendToast("Success", done);
        return after();
    }).catch(error => showError(error, failure));

    const setRole = (member, role) => run(patchRequest(path(member), { role }), text("roleChanged"), text("roleChangeFailed"));

    const confirm = () => pending.action === "transfer"
        ? run(postRequest(`organizations/${organizationId}/transfer`, { accountId: pending.member.accountId }), text("ownershipTransferred"), text("transferFailed"),
            () => Promise.all([refreshMembers(), refreshOrganizations()]))
        : run(deleteRequest(path(pending.member)), text("memberRemoved", { name: pending.member.name }), text("memberRemoveFailed"));

    const actionsFor = (member) => {
        const canPromote = myRole === "owner" && member.status === "active" && member.role !== "owner";
        const canRemove = ROLE_RANK[myRole] >= ROLE_RANK.manager && ROLE_RANK[member.role] < ROLE_RANK[myRole];
        return [
            canPromote && (member.role === "member"
                ? { label: text("makeManager"), icon: mdiAccountArrowUpOutline, onClick: () => setRole(member, "manager") }
                : { label: text("makeMember"), icon: mdiAccountArrowDownOutline, onClick: () => setRole(member, "member") }),
            canPromote && { label: text("transferOwnership"), icon: mdiCrownOutline, onClick: () => setPending({ member, action: "transfer" }) },
            canRemove && { label: text("removeMember"), icon: mdiAccountRemoveOutline, danger: true, onClick: () => setPending({ member, action: "remove" }) },
        ];
    };

    const action = pending?.action ?? "remove";
    return <div className="member-list">
        {members.map(member => <div key={member.accountId} className="org-row">
            <span className="org-row-text">
                <strong className="org-row-title">
                    {member.name}
                    <span className="settings-status">{text(`roles.${member.role}`, { defaultValue: member.role })}</span>
                    {member.status === "pending" && <span className="settings-status warning">{text("invitationPending")}</span>}
                </strong>
                <span className="org-row-meta">{member.username}</span>
            </span>
            <RowMenu name={member.name} items={actionsFor(member)} />
        </div>)}
        <ActionConfirmDialog open={pending !== null} setOpen={open => !open && setPending(null)} onConfirm={confirm} danger={action === "remove"}
            title={text(`${action}Title`, { name: pending?.member.name })} text={text(`${action}Confirm`)} action={text(action === "transfer" ? "transferOwnership" : "removeMember")} />
    </div>;
};
