import Icon from "@mdi/react";
import "./styles.sass";

export const Segmented = ({ options, value, onChange, label }) => (
    <div className="segmented" role="group" aria-label={label}>
        {options.map(option => <button type="button" key={option.value} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
            {option.icon && <Icon path={option.icon} size={0.7} />}{option.label}
        </button>)}
    </div>
);
