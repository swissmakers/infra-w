import { useTranslation } from "react-i18next";
import { DialogRow } from "@/common/components/Dialog";
import IconInput from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";
import ToggleSwitch from "@/common/components/ToggleSwitch";

// the first option is the default
const TERMINAL_KEYS = {
    backspaceMode: [["del", "DEL"], ["ctrl-h", "^H"]],
    deleteMode: [["vt", "VT"], ["del", "DEL"]],
    functionKeyMode: [["xterm", "Xterm"], ["vt", "VT"], ["linux", "Linux"]],
};

export const AdvancedPage = ({ config, setConfig, fields }) => {
    const { t } = useTranslation();
    const text = key => t(`servers.dialog.advanced.${key}`);

    return <>
        {fields.wakeOnLan && <DialogRow layout="toggle" label={text("wakeOnLan")} hint={text("wakeOnLanHint")} htmlFor="server-wake">
            <ToggleSwitch id="server-wake" checked={config.wakeOnLanEnabled ?? false} onChange={wakeOnLanEnabled => setConfig({ wakeOnLanEnabled })} />
        </DialogRow>}
        {fields.wakeOnLan && config.wakeOnLanEnabled && <>
            <DialogRow label={text("macAddress")} htmlFor="server-mac">
                <IconInput id="server-mac" autoComplete="off" placeholder="AA:BB:CC:DD:EE:FF" value={config.macAddress || ""} setValue={macAddress => setConfig({ macAddress })} />
            </DialogRow>
            <DialogRow label={text("broadcast")} hint={text("broadcastHint")} htmlFor="server-broadcast">
                <IconInput id="server-broadcast" autoComplete="off" placeholder="255.255.255.255" value={config.wakeOnLanBroadcast || ""}
                    setValue={value => setConfig({ wakeOnLanBroadcast: value.trim() })} />
            </DialogRow>
        </>}
        {fields.terminalKeys && Object.entries(TERMINAL_KEYS).map(([key, options]) => <DialogRow key={key} label={text(key)} htmlFor={`server-${key}`}>
            <SelectBox id={`server-${key}`} options={options.map(([value, label]) => ({ value, label }))} selected={config[key] || options[0][0]}
                setSelected={value => setConfig({ [key]: value })} />
        </DialogRow>)}
        {fields.certificate && <DialogRow layout="wide" label={text("certificate")} hint={text("certificateHint")} htmlFor="server-certificate">
            <IconInput id="server-certificate" autoComplete="off" value={config.certFingerprints || ""} setValue={certFingerprints => setConfig({ certFingerprints })} />
        </DialogRow>}
    </>;
};
