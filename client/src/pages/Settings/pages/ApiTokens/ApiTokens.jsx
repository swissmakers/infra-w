import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiContentCopy, mdiPlus } from "@mdi/js";
import Button from "@/common/components/Button";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import { SettingsSection } from "@/pages/Settings/components/SettingsLayout.jsx";
import { ApiTokenListItem } from "@/pages/Settings/components/ApiTokenListItem.jsx";
import { deleteRequest, getRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { useCopyToClipboard } from "@/common/hooks/useCopyToClipboard.js";
import { useToast } from "@/common/contexts";
import "./styles.sass";

const EXPIRY_DAYS = [30, 90, 365];
const EMPTY_FORM = { name: "", scope: "read", days: "90" };

export const ApiTokens = () => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    const copy = useCopyToClipboard();
    const [tokens, setTokens] = useState(null);
    const [failed, setFailed] = useState(false);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [created, setCreated] = useState(null);
    const [pendingRevoke, setPendingRevoke] = useState(null);
    const text = (key, values) => t(`settings.apiTokens.${key}`, values);

    const load = useCallback(() => getRequest("tokens").then(loaded => { setTokens(loaded); setFailed(false); }).catch(() => setFailed(true)), []);
    useEffect(() => { load(); }, [load]);

    const openDialog = () => {
        setForm(EMPTY_FORM);
        setCreated(null);
        setDialogOpen(true);
    };

    const closeDialog = () => setDialogOpen(false);

    const create = () => putRequest("tokens", { name: form.name.trim(), scope: form.scope, days: Number(form.days) })
        .then(token => { setCreated(token); return load(); })
        .catch(showError);

    const revoke = () => deleteRequest(`tokens/${pendingRevoke.id}`)
        .then(() => { sendToast("Success", text("revoked", { name: pendingRevoke.name })); return load(); })
        .catch(showError);

    return <>
        <SettingsSection actions={<Button text={text("create")} icon={mdiPlus} onClick={openDialog} />}>
            {failed ? <LoadFailed text={text("loadFailed")} onRetry={load} />
                : tokens?.length === 0 ? <ListEmpty title={text("empty")} text={text("emptyHint")} />
                    : tokens?.map(token => <ApiTokenListItem key={token.id} token={token}
                        actions={<Button type="secondary" text={text("revoke")} onClick={() => setPendingRevoke(token)} />} />)}
        </SettingsSection>

        <DialogProvider open={dialogOpen} onClose={closeDialog} isDirty={!created && form.name !== ""}>
            {created ? <DialogFrame title={text("createdTitle")} cancelText={t("common.actions.done")} onCancel={closeDialog}>
                <p>{text("createdHint")}</p>
                <div className="api-token-value">
                    <code aria-label={text("tokenValue")}>{created.token}</code>
                    <Button icon={mdiContentCopy} title={text("copy")} aria-label={text("copy")} onClick={() => copy(created.token)} />
                </div>
            </DialogFrame> : <DialogFrame title={text("create")} submitText={text("create")} disabled={!form.name.trim()} onCancel={closeDialog} onSubmit={create}>
                <p>{text("limits")}</p>
                <FormField label={text("name")} htmlFor="api-token-name">
                    <IconInput id="api-token-name" value={form.name} placeholder={text("namePlaceholder")}
                        setValue={name => setForm(prev => ({ ...prev, name }))} />
                </FormField>
                <FormField label={text("access")} htmlFor="api-token-scope">
                    <SelectBox id="api-token-scope" selected={form.scope} setSelected={scope => setForm(prev => ({ ...prev, scope }))}
                        options={["read", "write"].map(value => ({ value, label: text(`scopes.${value}`) }))} />
                </FormField>
                <FormField label={text("expiry")} htmlFor="api-token-days">
                    <SelectBox id="api-token-days" selected={form.days} setSelected={days => setForm(prev => ({ ...prev, days }))}
                        options={EXPIRY_DAYS.map(days => ({ value: String(days), label: text("days", { count: days }) }))} />
                </FormField>
            </DialogFrame>}
        </DialogProvider>

        <ActionConfirmDialog open={pendingRevoke !== null} setOpen={open => !open && setPendingRevoke(null)} onConfirm={revoke} danger
            title={text("revokeTitle", { name: pendingRevoke?.name })} text={text("revokeConfirm")} action={text("revoke")} />
    </>;
};
