// what a kind of server can be configured with
const SERVER_FIELDS = {
    ssh: { address: true, authTypes: ["password", "ssh"], jumpHosts: true, terminalKeys: true, wakeOnLan: true },
    telnet: { address: true, terminalKeys: true, wakeOnLan: true },
    rdp: { address: true, authTypes: ["password"], display: true, keyboardLayout: true, certificate: true, performance: true, wakeOnLan: true },
    vnc: { address: true, authTypes: ["password"], display: true, wakeOnLan: true },
};
const PROXMOX_FIELDS = {
    "pve-shell": { node: true },
    "pve-lxc": { node: true, vmid: true },
    "pve-qemu": { node: true, vmid: true, display: true },
};

export const getFieldConfig = (type, protocol) => PROXMOX_FIELDS[type] || SERVER_FIELDS[protocol] || SERVER_FIELDS.ssh;

export const getPages = ({ authTypes, jumpHosts, display, performance, wakeOnLan, terminalKeys, certificate }) => [
    "connection",
    authTypes && "identities",
    jumpHosts && "jumpHosts",
    display && "display",
    performance && "performance",
    (wakeOnLan || terminalKeys || certificate) && "advanced",
].filter(Boolean);
