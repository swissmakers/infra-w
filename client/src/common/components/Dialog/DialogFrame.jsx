import { useTranslation } from "react-i18next";
import Button from "@/common/components/Button";
import TabSwitcher from "@/common/components/TabSwitcher";

// size: "confirm", "wide" or "full"; with pages the frame shows their list on the left, on a phone as tabs
export const DialogFrame = ({ title, hint, size = "", pages, page, onPage, extra, error, cancelText, submitText, onCancel, onSubmit, disabled, busy, danger, children }) => {
    const { t } = useTranslation();

    const submit = (event) => {
        event.preventDefault();
        // a dialog opened from here is a React child, its submit would arrive here too
        event.stopPropagation();
        if (!disabled && !busy) onSubmit?.();
    };

    return <form className={`dialog-frame ${pages ? "paged" : size}`} onSubmit={submit} noValidate>
        <header className="dialog-header">
            <h2>{title}</h2>
            {hint && <p>{hint}</p>}
        </header>
        {pages && <TabSwitcher tabs={pages} activeTab={page} onTabChange={onPage} label={title} />}
        <div className="dialog-body" key={page} role={pages && "tabpanel"} aria-label={pages?.find(({ key }) => key === page)?.label}>
            {error && <p className="dialog-error" role="alert">{error}</p>}
            {children}
        </div>
        {(onCancel || submitText || extra) && <footer className="dialog-footer">
            {extra && <div className="dialog-extra">{extra}</div>}
            {onCancel && <Button type="secondary" text={cancelText ?? t(submitText ? "common.actions.cancel" : "common.actions.close")} onClick={onCancel} />}
            {submitText && <Button buttonType="submit" type={danger ? "destructive" : undefined} text={submitText} disabled={disabled} busy={busy} />}
        </footer>}
    </form>;
};

// label and hint on the left, the control on the right; "wide" puts the control below, "toggle" is for switches
export const DialogRow = ({ label, hint, htmlFor, layout = "", children }) => (
    <div className={`dialog-row ${layout}`}>
        <div className="dialog-row-text">
            <label htmlFor={htmlFor}>{label}</label>
            {hint && <p id={htmlFor && `${htmlFor}-hint`}>{hint}</p>}
        </div>
        <div className="dialog-row-control">{children}</div>
    </div>
);
