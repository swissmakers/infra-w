import { mdiDotsHorizontal } from "@mdi/js";
import { useTranslation } from "react-i18next";
import Button from "@/common/components/Button";
import { ContextMenu, ContextMenuItem, useContextMenu } from "@/common/components/ContextMenu";

// the "…" menu of a list row; false items are left out, so callers can write conditions inline
export const RowMenu = ({ name, items }) => {
    const { t } = useTranslation();
    const menu = useContextMenu();
    const shown = items.filter(Boolean);
    if (!shown.length) return null;

    const label = t("common.moreActions", { name });
    return <>
        <Button icon={mdiDotsHorizontal} title={label} aria-label={label} aria-haspopup="menu" aria-expanded={menu.isOpen} onClick={menu.toggle} />
        <ContextMenu isOpen={menu.isOpen} position={menu.position} onClose={menu.close} trigger={menu.triggerRef}>
            {shown.map(item => <ContextMenuItem key={item.label} {...item} />)}
        </ContextMenu>
    </>;
};
