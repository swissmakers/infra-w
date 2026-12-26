import { useState } from "react";
import "./styles.sass";

// A number that is out of range while it is typed ("6" on the way to "60") stays in the field
// and is only brought into range when the field is left.
export const NumberInput = ({ value, onChange, min, max, ...attributes }) => {
    const [draft, setDraft] = useState(null);
    const isValid = text => /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max;

    const change = (event) => {
        const text = event.target.value;
        setDraft(text);
        if (isValid(text)) onChange(Number(text));
    };

    const leave = () => {
        if (draft && !isValid(draft)) onChange(Math.max(min, Math.min(max, parseInt(draft, 10) || min)));
        setDraft(null);
    };

    return <input {...attributes} className="number-input" type="number" min={min} max={max} value={draft ?? value} onChange={change} onBlur={leave} />;
};
