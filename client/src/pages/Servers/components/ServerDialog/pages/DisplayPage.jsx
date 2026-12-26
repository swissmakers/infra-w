import { useTranslation } from "react-i18next";
import { DialogRow } from "@/common/components/Dialog";
import SelectBox from "@/common/components/SelectBox";
import ToggleSwitch from "@/common/components/ToggleSwitch";

const COLOR_DEPTHS = ["", "8", "16", "24", "32"];
const RESIZE_METHODS = ["display-update", "reconnect", "none"];

// layout ids as defined by Guacamole
const KEYBOARD_LAYOUTS = ["cs-cz-qwertz", "da-dk-qwerty", "de-ch-qwertz", "de-de-qwertz", "en-gb-qwerty", "en-us-qwerty",
    "es-es-qwerty", "es-latam-qwerty", "failsafe", "fr-be-azerty", "fr-ch-qwertz", "fr-fr-azerty", "hu-hu-qwertz",
    "it-it-qwerty", "ja-jp-qwerty", "pt-br-qwerty", "sv-se-qwerty", "tr-tr-qwerty"];

const keyboardLayoutLabel = (value, language) => {
    if (value === "failsafe") return "Unicode";
    const [lang, region, layout] = value.split("-");
    const locale = `${lang}-${region === "latam" ? "419" : region.toUpperCase()}`;
    return `${new Intl.DisplayNames([language], { type: "language", languageDisplay: "standard" }).of(locale)} (${layout.toUpperCase()})`;
};

export const DisplayPage = ({ config, setConfig, fields }) => {
    const { t, i18n } = useTranslation();
    const text = key => t(`servers.dialog.display.${key}`);
    const layouts = KEYBOARD_LAYOUTS.map(value => ({ value, label: keyboardLayoutLabel(value, i18n.language) }))
        .sort((a, b) => a.label.localeCompare(b.label, i18n.language));

    return <>
        <DialogRow label={text("colorDepth")} hint={text("colorDepthHint")} htmlFor="server-color-depth">
            <SelectBox id="server-color-depth" options={COLOR_DEPTHS.map(value => ({ value, label: text(`colorDepths.${value || "auto"}`) }))}
                selected={config.colorDepth ?? ""} setSelected={colorDepth => setConfig({ colorDepth })} />
        </DialogRow>
        <DialogRow label={text("resize")} htmlFor="server-resize">
            <SelectBox id="server-resize" options={RESIZE_METHODS.map(value => ({ value, label: text(`resizeMethods.${value}`) }))}
                selected={config.resizeMethod || "display-update"} setSelected={resizeMethod => setConfig({ resizeMethod })} />
        </DialogRow>
        {fields.keyboardLayout && <DialogRow label={text("keyboardLayout")} hint={text("keyboardLayoutHint")} htmlFor="server-keyboard-layout">
            <SelectBox id="server-keyboard-layout" options={layouts} selected={config.keyboardLayout || "en-us-qwerty"} setSelected={keyboardLayout => setConfig({ keyboardLayout })} />
        </DialogRow>}
        <DialogRow layout="toggle" label={text("sound")} htmlFor="server-sound">
            <ToggleSwitch id="server-sound" checked={config.enableAudio ?? true} onChange={enableAudio => setConfig({ enableAudio })} />
        </DialogRow>
    </>;
};
