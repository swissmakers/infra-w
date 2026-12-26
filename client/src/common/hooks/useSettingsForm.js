import { useCallback, useEffect, useState } from "react";
import { getRequest, patchRequest } from "@/common/utils/RequestUtil.js";
import { useToast } from "@/common/contexts";

const same = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");

// The settings behind one address: loads the stored values, keeps edits apart from them and saves both together.
// values stays null until they are loaded, so defaults can never be saved over them.
export const useSettingsForm = (path, { fields, saved, saveFailed }) => {
    const { sendToast, showError } = useToast();
    const [stored, setStored] = useState(null);
    const [edits, setEdits] = useState({});
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => getRequest(path).then((loaded) => {
        setStored(loaded);
        setFailed(false);
    }).catch(() => setFailed(true)), [path]);

    useEffect(() => { load(); }, [load]);

    const values = stored && { ...stored, ...edits };
    const dirty = Boolean(stored) && Object.keys(edits).some(key => !same(edits[key], stored[key]));

    const save = async (extra) => {
        setSaving(true);
        const body = Object.fromEntries(fields.map(key => [key, values[key]]));
        try {
            const result = await patchRequest(path, { ...body, ...extra });
            setStored({ ...stored, ...body, ...result });
            setEdits({});
            sendToast("Success", typeof saved === "function" ? saved(result) : saved);
            return true;
        } catch (error) {
            showError(error, saveFailed);
            return false;
        } finally {
            setSaving(false);
        }
    };

    return {
        values, stored, failed, load, dirty, saving, save,
        set: (key, value) => setEdits(prev => ({ ...prev, [key]: value })),
        discard: () => setEdits({}),
    };
};
