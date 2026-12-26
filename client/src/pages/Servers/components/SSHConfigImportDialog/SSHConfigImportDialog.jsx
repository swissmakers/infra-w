import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import FormField from "@/common/components/FormField";
import { postRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { ServerContext, IdentityContext, useToast } from "@/common/contexts";
import { keyId, keysOf, parseSshConfig } from "./sshConfig.js";

export const SSHConfigImportDialog = ({ open, onClose, currentFolderId }) => {
    const { t } = useTranslation();
    const { loadServers } = useContext(ServerContext);
    const { loadIdentities } = useContext(IdentityContext);
    const { sendToast } = useToast();
    const [content, setContent] = useState("");
    // the identity created for each uploaded key
    const [identityIds, setIdentityIds] = useState({});
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const text = (key, values) => t(`servers.sshConfigImport.${key}`, values);

    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        setContent("");
        setIdentityIds({});
        setError("");
    }

    const hosts = useMemo(() => parseSshConfig(content), [content]);
    const keys = useMemo(() => keysOf(hosts), [hosts]);

    const uploadKey = ({ id, name, user }) => {
        const input = document.createElement("input");
        input.type = "file";
        input.onchange = async () => {
            const file = input.files[0];
            if (!file) return;
            setError("");
            try {
                const identity = await putRequest("identities", { name, type: "ssh", sshKey: await file.text(), ...(user && { username: user }) });
                setIdentityIds(prev => ({ ...prev, [id]: identity.id }));
                loadIdentities();
            } catch (requestError) {
                setError(requestError.message || text("uploadFailed", { name }));
            }
        };
        input.click();
    };

    const addServers = async () => {
        setError("");
        setBusy(true);
        try {
            const { imported, skipped, errors } = await postRequest("entries/import/ssh-config", {
                folderId: currentFolderId,
                servers: hosts.map(({ name, ip, port, user, keyPaths }) => ({ name, ip, port, identities: keyPaths.map(path => identityIds[keyId(path, user)]).filter(Boolean) })),
            });
            sendToast(skipped || errors ? "Warning" : "Success", [text("added", { count: imported }), skipped > 0 && text("skipped", { count: skipped }),
                errors > 0 && text("failed", { count: errors })].filter(Boolean).join(" "));
            loadServers();
            onClose();
        } catch (requestError) {
            setError(requestError.message || text("addFailed"));
        } finally {
            setBusy(false);
        }
    };

    return <DialogProvider open={open} onClose={onClose} isDirty={Boolean(content.trim())}>
        <DialogFrame size="wide" title={text("title")} hint={text("hint")} error={error} busy={busy} disabled={hosts.length === 0}
            submitText={hosts.length ? text("add", { count: hosts.length }) : text("addNone")} onCancel={onClose} onSubmit={addServers}>
            <FormField label={text("content")} htmlFor="ssh-config">
                <textarea id="ssh-config" rows={10} value={content} onChange={event => setContent(event.target.value)} spellCheck={false}
                    placeholder={"Host web-01\n  HostName 192.0.2.10\n  User admin\n  IdentityFile ~/.ssh/id_ed25519"} />
            </FormField>
            {content.trim() && hosts.length === 0 && <p>{text("noHosts")}</p>}
            {keys.length > 0 && <>
                <p>{text("keysHint")}</p>
                {keys.map(key => <div className="dialog-item" key={key.id}>
                    <div className="dialog-item-head">
                        <div><strong>{key.name}</strong><p>{[key.path, key.user].filter(Boolean).join(" · ")}</p></div>
                        {identityIds[key.id] ? <span role="status">{text("uploaded")}</span>
                            : <Button type="secondary" text={text("upload")} aria-label={text("uploadName", { name: key.name })} onClick={() => uploadKey(key)} />}
                    </div>
                </div>)}
            </>}
        </DialogFrame>
    </DialogProvider>;
};
