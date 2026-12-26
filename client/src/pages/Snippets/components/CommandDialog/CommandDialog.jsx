import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import Editor from "@monaco-editor/react";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import LoadFailed from "@/common/components/LoadFailed";
import SelectBox from "@/common/components/SelectBox";
import { getRequest, patchRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { OS_OPTIONS, parseOsFilter } from "@/common/utils/osUtils.js";
import { useToast, useScripts, useSnippets } from "@/common/contexts";
import { registerInfraWLanguage } from "@/common/monaco/infra-w-lang.js";
import { EDITOR_OPTIONS } from "@/common/monaco/editorOptions.js";
import "@/common/monaco/setup.js";
import { EXAMPLE_SCRIPT } from "./exampleScript.js";
import "./styles.sass";

const EMPTY = { name: "", description: "", code: "", osFilter: [] };
// the server calls the code of a script "content" and that of a snippet "command"
const CODE_FIELD = { snippets: "command", scripts: "content" };

// adds or edits a snippet or a script, depending on kind
export const CommandDialog = ({ kind, open, onClose, editId, organizationId }) => {
    const { t } = useTranslation();
    const { sendToast } = useToast();
    const { loadAllSnippets } = useSnippets();
    const { loadAllScripts } = useScripts();
    // null while an existing one is loading
    const [form, setForm] = useState(null);
    const [initial, setInitial] = useState(null);
    const [error, setError] = useState("");
    const [loadFailed, setLoadFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    const isScript = kind === "scripts";
    const url = `${kind}/${editId}${organizationId ? `?organizationId=${organizationId}` : ""}`;
    const text = key => t(`${kind}.dialog.${key}`);

    const start = (value) => { setForm(value); setInitial(value); };

    const [target, setTarget] = useState(null);
    if (target?.open !== open || target.kind !== kind || target.editId !== editId) {
        setTarget({ open, kind, editId });
        setError("");
        setLoadFailed(false);
        start(open && !editId ? { ...EMPTY, code: isScript ? EXAMPLE_SCRIPT : "" } : null);
    }

    const load = isCurrent => getRequest(url).then((loaded) => {
        if (!isCurrent()) return;
        setLoadFailed(false);
        start({ name: loaded.name || "", description: loaded.description || "", code: loaded[CODE_FIELD[kind]] || "", osFilter: parseOsFilter(loaded.osFilter) });
    }).catch(() => isCurrent() && setLoadFailed(true));
    const loadOnOpen = useEffectEvent(load);

    useEffect(() => {
        if (!open || !editId) return;
        let current = true;
        loadOnOpen(() => current);
        return () => { current = false; };
    }, [open, kind, editId]);

    const change = changes => setForm(prev => ({ ...prev, ...changes }));

    const save = async () => {
        if (!form.name.trim() || !form.code.trim()) return setError(text("required"));
        setError("");
        setSaving(true);
        const { name, description, code, osFilter } = form;
        const payload = { name: name.trim(), description: description.trim(), [CODE_FIELD[kind]]: isScript ? code.trim() : code, osFilter: osFilter.length ? osFilter : null };
        try {
            if (editId) await patchRequest(url, payload);
            else await putRequest(kind, { ...payload, ...(organizationId && { organizationId }) });
            sendToast("Success", t(`${kind}.messages.${editId ? "saved" : "added"}`));
            await (isScript ? loadAllScripts() : loadAllSnippets());
            onClose();
        } catch (requestError) {
            setError(requestError.message || text("saveFailed"));
        } finally {
            setSaving(false);
        }
    };

    const add = t(`${kind}.page.add`);
    const codeLabel = text("code");

    return <DialogProvider open={open} onClose={onClose} isDirty={JSON.stringify(form) !== JSON.stringify(initial)}>
        <DialogFrame size={isScript ? "full" : "wide"} error={error} busy={saving} disabled={!form} onCancel={onClose} onSubmit={save}
            title={editId ? t("common.editName", { name: initial?.name ?? "" }) : add} submitText={editId ? t("common.actions.save") : add}>
            {loadFailed && <LoadFailed text={text("loadFailed")} onRetry={() => load(() => true)} />}
            {form && <>
                <div className="form-columns">
                    <FormField label={t("common.labels.name")} htmlFor="command-name">
                        <IconInput id="command-name" value={form.name} setValue={name => change({ name })} autoComplete="off" />
                    </FormField>
                    <FormField label={text("osFilter")} htmlFor="command-os">
                        <SelectBox id="command-os" options={OS_OPTIONS} selected={form.osFilter} setSelected={osFilter => change({ osFilter })} multiple placeholder={text("allSystems")} />
                    </FormField>
                </div>
                <FormField label={t("common.labels.description")} htmlFor="command-description">
                    <IconInput id="command-description" value={form.description} setValue={description => change({ description })} autoComplete="off" />
                </FormField>
                {isScript ? <div className="form-field">
                    <label>{codeLabel}</label>
                    <div className="script-editor">
                        <Editor height="100%" language="infra-w" theme="infra-w-dark" value={form.code} onChange={value => change({ code: value || "" })}
                            options={{ ...EDITOR_OPTIONS, ariaLabel: codeLabel }}
                            onMount={(_, monaco) => { registerInfraWLanguage(monaco); monaco.editor.setTheme("infra-w-dark"); }} />
                    </div>
                    <p className="form-hint">{text("codeHint")}</p>
                </div> : <FormField label={codeLabel} htmlFor="command-code">
                    <textarea id="command-code" rows={6} value={form.code} onChange={event => change({ code: event.target.value })} spellCheck={false} />
                </FormField>}
            </>}
        </DialogFrame>
    </DialogProvider>;
};
