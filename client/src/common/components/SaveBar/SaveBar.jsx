import { useTranslation } from "react-i18next";
import Button from "@/common/components/Button";
import "./styles.sass";

// form is what useSettingsForm returns
export const SaveBar = ({ form: { dirty, saving, save, discard } }) => {
    const { t } = useTranslation();
    if (!dirty) return null;
    return <div className="save-bar">
        <span role="status">{t("common.unsavedChanges")}</span>
        <Button type="secondary" text={t("common.actions.discard")} onClick={discard} disabled={saving} />
        <Button text={t("common.actions.save")} onClick={() => save()} busy={saving} />
    </div>;
};
