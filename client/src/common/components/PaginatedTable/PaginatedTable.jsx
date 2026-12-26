import Button from "@/common/components/Button";
import ListEmpty from "@/common/components/ListEmpty";
import { useTranslation } from "react-i18next";
import "./styles.sass";

export const PaginatedTable = ({
                                   data = [],
                                   columns = [],
                                   pagination,
                                   onPageChange,
                                   renderRow,
                                   onRowClick,
                                   getRowKey = (item, index) => item.id ?? index,
                                   loading = false,
                                   emptyState,
                                   className = "",
                                   columnTemplate,
                               }) => {
    const { t } = useTranslation();

    const totalPages = Math.ceil(pagination.total / pagination.itemsPerPage);
    const gridStyle = { "--table-columns": columnTemplate || `repeat(${columns.length}, minmax(0, 1fr))` };

    if (data.length === 0 && !loading) return <ListEmpty {...emptyState} />;

    return (
        <div className={`paginated-table-container ${className}`} style={gridStyle}>
            <div className="paginated-table">
                <div className="table-header">
                    {columns.map((column) => (
                        <div key={column.key} className={`header-cell ${column.className || ""}`}>{column.label}</div>
                    ))}
                </div>

                <div className="table-body" aria-busy={loading}>
                    {loading && data.length === 0 && <p className="table-loading" role="status">{t("common.loading")}</p>}
                    {data.map((item, index) => {
                        const key = getRowKey(item, index);

                        if (renderRow) {
                            return renderRow(item, index, key);
                        }

                        return (
                            <div
                                key={key}
                                className={`table-row ${onRowClick ? "clickable" : ""}`}
                                onClick={() => onRowClick?.(item)}
                            >
                                {columns.map((column) => (
                                    <div
                                        key={column.key}
                                        className={`cell ${column.className || ""}`}
                                        data-label={column.mobileLabel || ""}
                                    >
                                        {column.render ? column.render(item) : item[column.key]}
                                    </div>
                                ))}
                            </div>
                        );
                    })}
                </div>
            </div>

            {totalPages > 1 && (
                <div className="pagination">
                    <div className="pagination-info">
                        {t("common.table.pagination.showing", {
                            start: ((pagination.currentPage - 1) * pagination.itemsPerPage) + 1,
                            end: Math.min(pagination.currentPage * pagination.itemsPerPage, pagination.total),
                            total: pagination.total,
                        })}
                    </div>

                    <div className="pagination-controls">
                        <Button
                            text={t("common.table.pagination.previous")}
                            onClick={() => onPageChange(pagination.currentPage - 1)}
                            disabled={pagination.currentPage <= 1}
                            type="secondary"
                        />

                        <span className="page-info">
                            {t("common.table.pagination.pageInfo", {
                                current: pagination.currentPage,
                                total: totalPages,
                            })}
                        </span>

                        <Button
                            text={t("common.table.pagination.next")}
                            onClick={() => onPageChange(pagination.currentPage + 1)}
                            disabled={pagination.currentPage >= totalPages}
                            type="secondary"
                        />
                    </div>
                </div>
            )}
        </div>
    );
};
