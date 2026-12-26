import { useCallback, useContext, useEffect, useState } from "react";
import { mdiPlus, mdiCheck, mdiPencilOutline } from "@mdi/js";
import Icon from "@mdi/react";
import { useTranslation } from "react-i18next";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import { ContextMenuItem, ContextMenuSeparator } from "@/common/components/ContextMenu";
import { getRequest, postRequest, deleteRequest, putRequest, patchRequest } from "@/common/utils/RequestUtil.js";
import { ServerContext, useToast } from "@/common/contexts";
import "./styles.sass";

const TAG_COLORS = ["#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6", "#6366f1", "#8b5cf6", "#a855f7"];

const TagForm = ({ tag, onSave, onCancel, onDelete }) => {
    const { t } = useTranslation();
    const [name, setName] = useState(tag?.name ?? "");
    const [color, setColor] = useState(tag?.color ?? TAG_COLORS[0]);

    const handleKeyDown = (event) => {
        // the menu listens for the same keys
        event.stopPropagation();
        if (event.key === "Escape") onCancel();
    };

    const submit = (event) => {
        event.preventDefault();
        if (name.trim()) onSave({ name: name.trim(), color });
    };

    return <form className="tag-form" onSubmit={submit} onKeyDown={handleKeyDown}>
        <IconInput value={name} setValue={setName} placeholder={t("common.labels.name")} aria-label={t("common.labels.name")} autoFocus />
        <div className="tag-colors">
            {TAG_COLORS.map(value => <button type="button" key={value} title={value} aria-label={value} aria-pressed={value === color}
                style={{ backgroundColor: value }} onClick={() => setColor(value)} />)}
        </div>
        <div className="tag-form-actions">
            <Button type="secondary" text={t("common.actions.cancel")} onClick={onCancel} />
            <Button buttonType="submit" text={t(tag ? "common.actions.save" : "servers.tags.add")} disabled={!name.trim()} />
        </div>
        {tag && <Button type="secondary" text={t("servers.delete.tag.action")} onClick={onDelete} />}
    </form>;
};

// onDelete asks first, the question has to outlive this menu
export const TagsSubmenu = ({ entryId, entryTags = [], onDelete, onClose }) => {
    const { t } = useTranslation();
    const { loadServers } = useContext(ServerContext);
    const { showError } = useToast();
    const [tags, setTags] = useState([]);
    // "new", the tag being edited, or null for the list
    const [form, setForm] = useState(null);

    const loadTags = useCallback(() => getRequest("tags/list").then(setTags).catch(showError), [showError]);
    useEffect(() => { loadTags(); }, [loadTags]);

    const isAssigned = tag => entryTags.some(({ id }) => id === tag.id);

    const toggle = async (tag) => {
        try {
            await (isAssigned(tag) ? deleteRequest : postRequest)(`tags/${tag.id}/assign/${entryId}`);
            loadServers();
            onClose?.();
        } catch (error) {
            showError(error);
        }
    };

    const save = async (values) => {
        try {
            if (form === "new") return await toggle(await putRequest("tags", values));
            await patchRequest(`tags/${form.id}`, values);
            await loadTags();
            loadServers();
            setForm(null);
        } catch (error) {
            showError(error);
        }
    };

    if (form) return <TagForm tag={form === "new" ? null : form} onSave={save} onCancel={() => setForm(null)} onDelete={() => { onDelete(form); onClose?.(); }} />;

    return <div className="tags-submenu">
        <ContextMenuItem icon={mdiPlus} label={t("servers.tags.add")} onClick={() => setForm("new")} />
        {tags.length > 0 && <ContextMenuSeparator />}
        {tags.map(tag => <ContextMenuItem key={tag.id} customContent={<div className="tag-item">
            <button type="button" role="menuitemcheckbox" aria-checked={isAssigned(tag)} onClick={() => toggle(tag)}>
                <span className="tag-color" style={{ backgroundColor: tag.color }} />
                <span className="tag-name">{tag.name}</span>
                {isAssigned(tag) && <Icon path={mdiCheck} size={0.7} />}
            </button>
            <Button icon={mdiPencilOutline} title={t("common.editName", { name: tag.name })} aria-label={t("common.editName", { name: tag.name })} onClick={() => setForm(tag)} />
        </div>} />)}
    </div>;
};
