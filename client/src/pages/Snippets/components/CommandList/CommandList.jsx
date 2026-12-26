import "./styles.sass";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDrag, useDrop } from "react-dnd";
import Icon from "@mdi/react";
import { mdiDragVertical, mdiPencilOutline, mdiTrashCanOutline } from "@mdi/js";
import { deleteRequest, patchRequest } from "@/common/utils/RequestUtil.js";
import Button from "@/common/components/Button";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import ListEmpty from "@/common/components/ListEmpty";
import RowMenu from "@/common/components/RowMenu";
import { parseOsFilter } from "@/common/utils/osUtils.js";
import { useSnippets, useScripts, useToast } from "@/common/contexts";

const CommandRow = ({ item, kind, onEdit, onDelete, onReposition, onRun, reorderable, t }) => {
    const [{ isDragging }, drag] = useDrag({ type: kind, item: { id: item.id }, canDrag: reorderable, collect: m => ({ isDragging: m.isDragging() }) });
    const [{ isOver }, drop] = useDrop({ accept: kind, drop: dragged => dragged.id !== item.id && onReposition(dragged.id, item.id),
        collect: m => ({ isOver: m.isOver() && m.getItem()?.id !== item.id }) });
    const osFilter = parseOsFilter(item.osFilter);
    const preview = kind === "scripts" ? item.content?.split("\n").find(line => line.trim() && !line.startsWith("#!")) : item.command;

    return (
        <div className={`command-row${isDragging ? " dragging" : ""}${isOver ? " drop-target" : ""}`} ref={node => drag(drop(node))}>
            <Icon path={mdiDragVertical} size={0.75} className={`drag-handle${reorderable ? "" : " hidden"}`} />
            <div className="command-name">
                <strong>{item.name}</strong>
                {item.description && <span>{item.description}</span>}
            </div>
            <code className="command-preview" title={kind === "scripts" ? item.content : item.command}>{preview}</code>
            <div className="command-meta">
                {osFilter.length > 0 && <span title={osFilter.join(", ")}>{osFilter.length === 1 ? osFilter[0] : t("snippets.list.systems", { count: osFilter.length })}</span>}
            </div>
            <div className="command-actions">
                {onRun ? <Button type="secondary" text={t("scripts.run.action")} aria-label={t("scripts.run.titleFor", { name: item.name })} onClick={() => onRun(item)} />
                    : <Button type="secondary" text={t("common.actions.edit")} aria-label={t("common.editName", { name: item.name })} onClick={() => onEdit(item.id)} />}
                <RowMenu name={item.name} items={[
                    onRun && { label: t("common.actions.edit"), icon: mdiPencilOutline, onClick: () => onEdit(item.id) },
                    { label: t("common.actions.delete"), icon: mdiTrashCanOutline, onClick: () => onDelete(item), danger: true },
                ]} />
            </div>
        </div>
    );
};

export const CommandList = ({ kind, items, onEdit, onRun, organizationId, filtered }) => {
    const { t } = useTranslation();
    const { loadAllSnippets } = useSnippets();
    const { loadAllScripts } = useScripts();
    const { sendToast, showError } = useToast();
    const [pendingDelete, setPendingDelete] = useState(null);
    const queryParams = organizationId ? `?organizationId=${organizationId}` : "";
    const reload = kind === "scripts" ? loadAllScripts : loadAllSnippets;

    const deleteItem = async () => {
        try {
            await deleteRequest(`${kind}/${pendingDelete.id}${queryParams}`);
            sendToast("Success", t(`${kind}.messages.deleted`));
            await reload();
        } catch (error) {
            showError(error, t(`${kind}.messages.deleteFailed`));
        }
    };

    const reposition = async (sourceId, targetId) => {
        try {
            await patchRequest(`${kind}/${sourceId}/reposition${queryParams}`, { targetId });
            await reload();
        } catch (error) {
            showError(error, t("snippets.messages.reorderFailed"));
        }
    };

    if (!items.length) return filtered ? <ListEmpty title={t("snippets.list.noMatch")} />
        : <ListEmpty title={t(`${kind}.list.empty`)} text={t(`${kind}.list.emptyHint`)} />;

    return <>
        <div className="command-list">
            {items.map(item => <CommandRow key={item.id} item={item} kind={kind} onEdit={onEdit} onRun={onRun} reorderable={!filtered}
                onDelete={setPendingDelete} onReposition={reposition} t={t} />)}
        </div>
        <ActionConfirmDialog open={pendingDelete !== null} setOpen={open => !open && setPendingDelete(null)} onConfirm={deleteItem} danger
            title={t("common.deleteName", { name: pendingDelete?.name })} text={t("common.cannotBeUndone")} action={t(`${kind}.list.delete`)} />
    </>;
};
