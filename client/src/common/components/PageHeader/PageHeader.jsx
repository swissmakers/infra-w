import "./styles.sass";

const PageHeader = ({ title, subtitle, children }) => (
    <header className="page-header">
        <div className="page-header-text">
            <h1>{title}</h1>
            {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
        {children && <div className="page-header-actions">{children}</div>}
    </header>
);

export default PageHeader;
