import "./styles.sass";

export const FormField = ({ label, htmlFor, hint, children }) => (
    <div className="form-field">
        <label htmlFor={htmlFor}>{label}</label>
        {children}
        {hint && <p className="form-hint" id={htmlFor && `${htmlFor}-hint`}>{hint}</p>}
    </div>
);
