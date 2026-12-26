import Icon from "@mdi/react";
import { mdiCheck } from "@mdi/js";
import "./styles.sass";

export const Checkbox = ({ id, checked, onChange, disabled = false, label }) => (
    <div className="check-item">
        <div className={`checkbox${disabled ? " disabled" : ""}`}>
            <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} disabled={disabled} id={id} />
            <label htmlFor={id} className="checkbox-box" aria-hidden="true"><Icon path={mdiCheck} /></label>
        </div>
        <label htmlFor={id}>{label}</label>
    </div>
);
