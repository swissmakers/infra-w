import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiContentCopy } from "@mdi/js";
import { DialogProvider, DialogFrame, DialogRow } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import Checkbox from "@/common/components/Checkbox";
import IconInput from "@/common/components/IconInput";
import { useCopyToClipboard } from "@/common/hooks/useCopyToClipboard.js";
import { formatBytes, formatDate, formatNumber } from "@/common/utils/formatUtils.js";
import { getFullPath, parsePermissions, permissionsToMode, formatOctal, formatPermissionsString } from "../../utils/fileUtils";

const ALGORITHMS = ["md5", "sha1", "sha256", "sha512"];
const WHO = ["owner", "group", "others"];
const RIGHTS = [["r", "read"], ["w", "write"], ["x", "execute"]];

export const PropertiesDialog = ({ open, onClose, item, path, sendOperation, OPERATIONS, onRegisterHandler }) => {
    const { t } = useTranslation();
    const copyToClipboard = useCopyToClipboard();
    const [page, setPage] = useState("general");
    const [stats, setStats] = useState(null);
    const [folderSize, setFolderSize] = useState(null);
    const [checksums, setChecksums] = useState({});
    // what the server is still working out: "size" or a checksum algorithm
    const [pending, setPending] = useState([]);
    // null shows the mode on the server, a text is what the user typed
    const [octal, setOctal] = useState(null);

    const isFolder = !item || item.type === "folder";
    const fullPath = item ? getFullPath(path, item.name) : path;
    const text = (key, values) => t(`servers.fileManager.properties.${key}`, values);

    const [target, setTarget] = useState(null);
    if (target?.open !== open || target.fullPath !== fullPath) {
        setTarget({ open, fullPath });
        setPage("general");
        setStats(null);
        setFolderSize(null);
        setChecksums({});
        setPending([]);
        setOctal(null);
    }

    const requestStats = useEffectEvent(() => sendOperation(OPERATIONS.STAT, { path: fullPath }));
    useEffect(() => {
        if (open) requestStats();
    }, [open, fullPath]);

    const handleMessage = useCallback(({ operation, payload }) => {
        const done = key => setPending(prev => prev.filter(other => other !== key));
        if (operation === OPERATIONS.STAT) {
            setStats(payload);
        } else if (operation === OPERATIONS.CHECKSUM) {
            setChecksums(prev => ({ ...prev, [payload.algorithm]: payload.hash }));
            done(payload.algorithm);
        } else if (operation === OPERATIONS.FOLDER_SIZE) {
            setFolderSize(payload.size);
            done("size");
        } else if (operation === OPERATIONS.ERROR) {
            setPending([]);
        }
    }, [OPERATIONS]);

    useEffect(() => {
        if (open) onRegisterHandler?.(handleMessage);
        return () => { onRegisterHandler?.(null); };
    }, [open, handleMessage, onRegisterHandler]);

    const calculate = (key, operation, payload) => {
        setPending(prev => [...prev, key]);
        sendOperation(operation, { path: fullPath, ...payload });
    };

    const mode = stats?.mode ?? item?.mode;
    const shownOctal = octal ?? (mode === undefined ? "" : formatOctal(mode));
    const permissions = shownOctal.length === 3 ? parsePermissions(parseInt(shownOctal, 8)) : null;
    const toggle = (who, right) => setOctal(formatOctal(permissionsToMode({ ...permissions, [who]: { ...permissions[who], [right]: !permissions[who][right] } })));
    const savePermissions = () => {
        sendOperation(OPERATIONS.CHMOD, { path: fullPath, mode: parseInt(shownOctal, 8) });
        onClose();
    };

    const size = isFolder ? folderSize : stats?.size ?? item?.size;
    const date = seconds => seconds ? formatDate(seconds * 1000) : "–";
    const copyButton = (value, name) => {
        const label = t("servers.scriptDialogs.copyValue", { name });
        return <Button icon={mdiContentCopy} title={label} aria-label={label} onClick={() => copyToClipboard(value)} />;
    };
    const row = (label, value, button) => <div><dt>{label}</dt><dd>{value}</dd>{button}</div>;

    const pages = ["general", "permissions", ...(isFolder ? [] : ["checksums"])].map(key => ({ key, label: text(`pages.${key}`) }));

    return <DialogProvider open={open} onClose={onClose} isDirty={octal !== null}>
        <DialogFrame title={item?.name || path} pages={pages} page={page} onPage={setPage} onCancel={onClose} onSubmit={savePermissions}
            submitText={page === "permissions" ? t("common.actions.save") : undefined} disabled={!permissions || octal === null}>
            {page === "general" && <dl className="value-list">
                {row(text("path"), <code>{fullPath}</code>, copyButton(fullPath, text("path")))}
                {row(text("size"), size === null || size === undefined ? "–" : `${formatBytes(size)} (${text("bytes", { value: formatNumber(size) })})`,
                    isFolder && folderSize === null && <Button type="secondary" text={text("calculate")} busy={pending.includes("size")} onClick={() => calculate("size", OPERATIONS.FOLDER_SIZE)} />)}
                {row(text("owner"), stats?.owner || "–")}
                {row(text("group"), stats?.group || "–")}
                {row(text("modified"), date(stats?.mtime || item?.last_modified))}
                {row(text("accessed"), date(stats?.atime))}
            </dl>}
            {page === "permissions" && <>
                {WHO.map(who => <DialogRow key={who} label={text(who)}>
                    {RIGHTS.map(([right, key]) => <Checkbox key={right} id={`permission-${who}-${right}`} label={text(key)}
                        checked={Boolean(permissions?.[who][right])} disabled={!permissions} onChange={() => toggle(who, right)} />)}
                </DialogRow>)}
                <DialogRow label={text("octal")} htmlFor="permission-octal" hint={permissions && `${isFolder ? "d" : "-"}${formatPermissionsString(parseInt(shownOctal, 8))}`}>
                    <div className="short"><IconInput id="permission-octal" inputMode="numeric" maxLength={3} value={shownOctal} setValue={value => setOctal(value.replace(/[^0-7]/g, ""))} /></div>
                </DialogRow>
            </>}
            {page === "checksums" && <dl className="value-list">
                {ALGORITHMS.map(algorithm => <div key={algorithm}>
                    <dt>{algorithm.toUpperCase()}</dt>
                    <dd>{checksums[algorithm] && <code>{checksums[algorithm]}</code>}</dd>
                    {checksums[algorithm] ? copyButton(checksums[algorithm], algorithm.toUpperCase())
                        : <Button type="secondary" text={text("calculate")} busy={pending.includes(algorithm)} onClick={() => calculate(algorithm, OPERATIONS.CHECKSUM, { algorithm })} />}
                </div>)}
            </dl>}
        </DialogFrame>
    </DialogProvider>;
};
