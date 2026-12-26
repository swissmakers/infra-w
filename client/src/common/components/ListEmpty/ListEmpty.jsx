import "./styles.sass";

// says what is missing and what the list is for
export const ListEmpty = ({ title, text, children }) => (
    <div className="list-empty">
        <strong>{title}</strong>
        {text && <p>{text}</p>}
        {children && <div className="list-empty-actions">{children}</div>}
    </div>
);
