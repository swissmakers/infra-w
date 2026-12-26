import { useTranslation } from "react-i18next";
import { DialogRow } from "@/common/components/Dialog";
import IconInput from "@/common/components/IconInput";
import Segmented from "@/common/components/Segmented";
import { protocolPort } from "@/common/utils/protocols.js";
import IconChooser from "../components/IconChooser";

const PROTOCOL_NAMES = { ssh: "SSH", rdp: "RDP", vnc: "VNC", telnet: "Telnet" };
const PROTOCOL_OPTIONS = Object.entries(PROTOCOL_NAMES).map(([value, label]) => ({ value, label }));

export const ConnectionPage = ({ server, update, config, setConfig, fields, isNew, onProtocolChange }) => {
    const { t } = useTranslation();
    const text = (key, values) => t(`servers.dialog.fields.${key}`, values);
    const protocol = config.protocol || "ssh";
    const protocolName = PROTOCOL_NAMES[protocol];

    return <>
        <DialogRow label={text("name")} htmlFor="server-name">
            <IconInput id="server-name" autoComplete="off" value={server.name} setValue={name => update({ name })} />
            <IconChooser selected={server.icon} setSelected={icon => update({ icon })} />
        </DialogRow>
        {fields.address && <>
            <DialogRow label={text("protocol")}>
                {isNew ? <Segmented label={text("protocol")} options={PROTOCOL_OPTIONS} value={protocol} onChange={onProtocolChange} /> : protocolName}
            </DialogRow>
            <DialogRow label={text("address")} hint={text("addressHint")} htmlFor="server-address">
                <IconInput id="server-address" autoComplete="off" value={config.ip || ""} setValue={ip => setConfig({ ip: ip.trim() })} />
            </DialogRow>
            <DialogRow label={text("port")} hint={text("portHint", { protocol: protocolName, port: protocolPort(protocol) })} htmlFor="server-port">
                <div className="short"><IconInput id="server-port" inputMode="numeric" autoComplete="off" value={config.port || ""} setValue={port => setConfig({ port: port.trim() })} /></div>
            </DialogRow>
        </>}
        {fields.node && <DialogRow label={text("nodeName")} htmlFor="server-node">
            <IconInput id="server-node" autoComplete="off" value={config.nodeName || ""} setValue={nodeName => setConfig({ nodeName })} />
        </DialogRow>}
        {fields.vmid && <DialogRow label={text("vmid")} htmlFor="server-vmid">
            <div className="short"><IconInput id="server-vmid" inputMode="numeric" autoComplete="off" value={config.vmid || ""} setValue={vmid => setConfig({ vmid })} /></div>
        </DialogRow>}
    </>;
};
