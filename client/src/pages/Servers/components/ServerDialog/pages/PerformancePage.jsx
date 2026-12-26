import { useTranslation } from "react-i18next";
import { DialogRow } from "@/common/components/Dialog";
import ToggleSwitch from "@/common/components/ToggleSwitch";

const DEFAULTS = { enableWallpaper: true, enableTheming: true, enableFontSmoothing: true, enableFullWindowDrag: false,
    enableDesktopComposition: false, enableMenuAnimations: false };

export const PerformancePage = ({ config, setConfig }) => {
    const { t } = useTranslation();
    return <>
        <p>{t("servers.dialog.performance.description")}</p>
        {Object.entries(DEFAULTS).map(([key, fallback]) => <DialogRow key={key} layout="toggle" label={t(`servers.dialog.performance.${key}`)} htmlFor={`server-${key}`}>
            <ToggleSwitch id={`server-${key}`} checked={config[key] ?? fallback} onChange={value => setConfig({ [key]: value })} />
        </DialogRow>)}
    </>;
};
