import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import "./styles.sass";
import { mdiDownload, mdiTrashCanOutline, mdiClose } from "@mdi/js";
import { useTranslation } from "react-i18next";
import { Button } from "@/common/components/Button/Button";

export const SelectionActionBar = ({ selectedItems, onClearSelection, onDownload, onDelete, containerRef }) => {
    const { t } = useTranslation();
    const count = selectedItems.length;
    const [portalTarget, setPortalTarget] = useState(null);

    useLayoutEffect(() => {
        if (count === 0) return;
        setPortalTarget(containerRef?.current?.closest('.file-manager') ?? null);
    }, [count, containerRef]);

    if (count === 0 || !portalTarget) return null;

    return createPortal(
        <div className="selection-action-bar">
            <Button icon={mdiClose} onClick={onClearSelection} title={t("servers.fileManager.selection.clearSelection")}
                aria-label={t("servers.fileManager.selection.clearSelection")} />
            <span className="selection-count">{t("servers.fileManager.selection.selected", { count })}</span>
            <Button type="secondary" icon={mdiDownload} text={t("common.actions.download")} onClick={onDownload} />
            <Button icon={mdiTrashCanOutline} text={t("common.actions.delete")} type="destructive" onClick={onDelete} />
        </div>,
        portalTarget
    );
};