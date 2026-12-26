import i18n from "@/i18n.js";
import { getSessionToken } from "@/common/utils/sessionToken.js";
import { serverText } from "@/common/utils/serverMessages.js";

const requestError = (status, data) => Object.assign(
    new Error(serverText(i18n.t, data?.message) || i18n.t("common.requestErrors.status", { status })), { status, code: data?.code ?? status, serverTime: data?.serverTime });

// no limit on the total time; gives up when no bytes leave for stallTimeout while the body is being sent
export const uploadFile = (url, body, { onProgress, signal, stallTimeout = 60000 } = {}) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let stallTimer, stalled = false;
    const watch = () => {
        clearTimeout(stallTimer);
        stallTimer = setTimeout(() => { stalled = true; xhr.abort(); }, stallTimeout);
    };
    const fail = (key) => () => {
        clearTimeout(stallTimer);
        reject(Object.assign(new Error(i18n.t(`common.requestErrors.${stalled ? "timeout" : key}`)), { transient: stalled || key === "network" }));
    };

    xhr.upload.addEventListener("progress", (event) => {
        watch();
        onProgress?.(event.loaded, event.total);
    });
    // the server may still be writing to the remote host after the last byte left
    xhr.upload.addEventListener("load", () => clearTimeout(stallTimer));

    xhr.onload = () => {
        clearTimeout(stallTimer);
        let data = null;
        try { data = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(data ?? { success: true });
        else reject(requestError(xhr.status, data));
    };
    xhr.onerror = fail("network");
    xhr.onabort = fail("cancelled");
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });

    xhr.open("POST", url, true);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    watch();
    xhr.send(body);
});

export const request = async (url, method, body, headers) => {
    url = url.startsWith("/") ? url.substring(1) : url;

    const fullUrl = `/api/${url}`;

    const response = await fetch(fullUrl, {
        method: method,
        headers: {...headers, "Content-Type": "application/json"},
        body: body ? JSON.stringify(body) : undefined
    });

    const rawData = await response.text();
    let data = rawData;
    try { data = rawData ? JSON.parse(rawData) : rawData; } catch {}

    if (!response.ok) throw requestError(response.status, data);

    return data;
}

export const downloadRequest = async (url) => {
    const fullUrl = url;

    const response = await fetch(fullUrl, {
        method: "GET",
        headers: {"Content-Type": "application/json"},
    });

    if (!response.ok) throw requestError(response.status);

    return response.blob();
}

export const sessionRequest = (url, method, token, body) => {
    return request(url, method, body, {"Authorization": `Bearer ${token}`});
}

export const getRequest = (url) => {
    return sessionRequest(url, "GET", getSessionToken());
}

export const postRequest = (url, body) => {
    return sessionRequest(url, "POST", getSessionToken(), body);
}

export const putRequest = (url, body) => {
    return sessionRequest(url, "PUT", getSessionToken(), body);
}

export const deleteRequest = (url) => {
    return sessionRequest(url, "DELETE", getSessionToken());
}

export const patchRequest = (url, body) => {
    return sessionRequest(url, "PATCH", getSessionToken(), body);
}

export const triggerDownload = (href, fileName = "") => {
    const link = document.createElement("a");
    link.href = href;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
};

// A form posted into a hidden frame lets the browser stream the answer straight to disk.
// Only an error answer loads as a document into the frame.
export const postDownload = (url, fields, onError) => {
    const frame = Object.assign(document.createElement("iframe"), { name: `download-${Date.now()}`, hidden: true });
    const form = Object.assign(document.createElement("form"), { method: "POST", action: url, target: frame.name, hidden: true });
    for (const [name, value] of Object.entries(fields)) form.append(Object.assign(document.createElement("input"), { type: "hidden", name, value }));

    frame.addEventListener("load", () => {
        let data = null;
        try { data = JSON.parse(frame.contentDocument.body.textContent); } catch {}
        if (data?.message) onError(new Error(serverText(i18n.t, data.message)));
        frame.remove();
    });
    document.body.append(frame, form);
    form.submit();
    form.remove();
};

// header auth keeps the token out of URLs and proxy logs
export const saveDownload = async (url, fileName) => {
    const response = await fetch(`/api/${url}`, { headers: { Authorization: `Bearer ${getSessionToken()}` } });
    if (!response.ok) throw requestError(response.status, await response.json().catch(() => null));
    const href = URL.createObjectURL(await response.blob());
    triggerDownload(href, fileName);
    setTimeout(() => URL.revokeObjectURL(href), 60000);
};

// the browser fetches these itself, so the token has to go in the query
export const downloadFile = (url) => {
    url = url.startsWith("/") ? url.substring(1) : url;
    const separator = url.includes("?") ? "&" : "?";
    triggerDownload(`/api/${url}${separator}token=${encodeURIComponent(getSessionToken())}`);
};

export const sftpUrl = (sessionId, { action = "", path, preview = false, directory = false } = {}) => {
    const params = new URLSearchParams({ sessionId, sessionToken: getSessionToken() });
    if (path !== undefined) params.set("path", path);
    if (preview) params.set("preview", "true");
    if (directory) params.set("directory", "true");
    return `/api/entries/sftp${action}?${params}`;
};

export const getRawRequest = async (url) => {
    url = url.startsWith("/") ? url.substring(1) : url;
    const fullUrl = `/api/${url}`;

    const response = await fetch(fullUrl, {
        method: "GET",
        headers: { "Authorization": `Bearer ${getSessionToken()}` },
    });

    if (!response.ok) throw requestError(response.status);

    return response;
}