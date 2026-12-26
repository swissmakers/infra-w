import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { mdiClose, mdiPlus } from "@mdi/js";
import Button from "@/common/components/Button";
import SelectBox from "@/common/components/SelectBox";
import { flattenEntries } from "@/common/utils/inventory.js";
import { ServerContext } from "@/common/contexts";

export const JumpHostPage = ({ config, setConfig, editServerId }) => {
    const { t } = useTranslation();
    const { servers } = useContext(ServerContext);
    const text = (key, values) => t(`servers.dialog.jumpHosts.${key}`, values);
    const jumpHosts = config.jumpHosts || [];
    const setJumpHosts = list => setConfig({ jumpHosts: list });
    const hosts = flattenEntries(servers).filter(entry => entry.type === "server" && entry.protocol === "ssh" && entry.id !== Number(editServerId));
    const free = hosts.filter(host => !jumpHosts.includes(host.id));
    const optionsFor = id => hosts.filter(host => host.id === id || !jumpHosts.includes(host.id)).map(host => ({ value: host.id, label: `${host.name} (${host.ip})` }));

    if (!hosts.length) return <p>{text("noServers")}</p>;
    return <>
        <p>{text("description")}</p>
        {jumpHosts.map((id, index) => <div className="jump-host" key={index}>
            <span>{index + 1}</span>
            <SelectBox options={optionsFor(id)} selected={id} searchable={hosts.length > 5} setSelected={value => setJumpHosts(jumpHosts.map((host, position) => position === index ? value : host))} />
            <Button icon={mdiClose} title={text("remove", { number: index + 1 })} aria-label={text("remove", { number: index + 1 })}
                onClick={() => setJumpHosts(jumpHosts.filter((_, position) => position !== index))} />
        </div>)}
        {free.length > 0 && <div className="dialog-add">
            <Button type="secondary" icon={mdiPlus} text={text("add")} onClick={() => setJumpHosts([...jumpHosts, free[0].id])} />
        </div>}
    </>;
};
