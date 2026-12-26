import { useEffect, useState, useCallback, useMemo, useContext } from "react";
import { getRequest, saveDownload } from "@/common/utils/RequestUtil.js";
import { mdiDownload } from "@mdi/js";
import PageHeader from "@/common/components/PageHeader";
import Button from "@/common/components/Button";
import LoadFailed from "@/common/components/LoadFailed";
import AuditTable from "./components/AuditTable";
import AuditFilters from "./components/AuditFilters";
import AuditRetention from "./components/AuditRetention";
import { useTranslation } from "react-i18next";
import { useToast, UserContext } from "@/common/contexts";

const filterParams = (filters, { paging = true } = {}) => new URLSearchParams(Object.entries(filters)
    .filter(([key, value]) => value !== "" && value != null && (paging || !["limit", "offset"].includes(key)))
    .map(([key, value]) => [key, String(value)]));

export const Audit = () => {
    const { t } = useTranslation();
    const { showError } = useToast();
    const { user } = useContext(UserContext);
    const [auditLogs, setAuditLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [metadata, setMetadata] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [filters, setFilters] = useState({
        organizationId: null,
        category: "",
        action: "",
        actorId: null,
        startDate: "",
        endDate: "",
        limit: 50,
        offset: 0,
    });
    const [total, setTotal] = useState(0);
    const [forbidden, setForbidden] = useState(false);
    const [failures, setFailures] = useState({ filters: false, logs: false });
    const failed = failures.filters || failures.logs;
    const [attempt, setAttempt] = useState(0);
    const filtered = Object.entries(filters).some(([key, value]) => !["limit", "offset"].includes(key) && value !== "" && value !== null);

    const pagination = useMemo(() => ({
        total,
        currentPage: Math.floor(filters.offset / filters.limit) + 1,
        itemsPerPage: filters.limit,
    }), [total, filters.offset, filters.limit]);

    useEffect(() => {
        if (user?.role !== "admin") return;
        const fetchMetadata = async () => {
            try {
                const params = new URLSearchParams();
                if (filters.organizationId !== null && filters.organizationId !== "") {
                    params.set("organizationId", String(filters.organizationId));
                }
                const path = params.toString() ? `audit/metadata?${params}` : "audit/metadata";
                const metadataRes = await getRequest(path);
                setMetadata(metadataRes);
                setForbidden(false);
                setFailures(prev => ({ ...prev, filters: false }));
            } catch (error) {
                if (error?.code === 403 || error?.message === "Forbidden") setForbidden(true);
                else setFailures(prev => ({ ...prev, filters: true }));
            }
        };
        fetchMetadata();
    }, [filters.organizationId, attempt, user?.role]);

    useEffect(() => {
        if (user?.role !== "admin") return;
        const fetchAuditLogs = async () => {
            try {
                const response = await getRequest(`audit/logs?${filterParams(filters)}`);
                setAuditLogs(response.logs);
                setTotal(response.total);
                setForbidden(false);
                setFailures(prev => ({ ...prev, logs: false }));
            } catch (error) {
                if (error?.code === 403 || error?.message === "Forbidden") setForbidden(true);
                else setFailures(prev => ({ ...prev, logs: true }));
            } finally {
                setLoading(false);
            }
        };
        fetchAuditLogs();
    }, [filters, attempt, user?.role]);

    const retry = () => {
        setLoading(true);
        setAttempt(value => value + 1);
    };

    const handleFilterChange = useCallback((newFilters) => {
        setLoading(true);
        setFilters(prev => {
            const next = { ...prev, ...newFilters, offset: 0 };
            if (Object.prototype.hasOwnProperty.call(newFilters, "organizationId")) {
                next.actorId = null;
            }
            return next;
        });
    }, []);

    const handlePageChange = useCallback((page) => {
        setLoading(true);
        setFilters(prev => ({ ...prev, offset: (page - 1) * prev.limit }));
    }, []);

    const exportCsv = () => {
        setExporting(true);
        saveDownload(`audit/export?${filterParams(filters, { paging: false })}`, `infra-w-audit-${new Date().toISOString().slice(0, 10)}.csv`)
            .catch(error => showError(error, t("audit.export.failed")))
            .finally(() => setExporting(false));
    };

    const available = user?.role === "admin" && !forbidden;

    return (
        <div className="audit-page page-document">
            <PageHeader title={t("audit.page.title")}>
                {available && <>
                    <AuditRetention />
                    <Button type="secondary" icon={mdiDownload} text={t("audit.export.button")} onClick={exportCsv} disabled={exporting || failed || total === 0} />
                </>}
            </PageHeader>
            {!available
                ? <p role="alert">{t("settings.unavailablePageDescription")}</p>
                : <>
                    <AuditFilters filters={filters} filtered={filtered} metadata={metadata} organizations={metadata?.organizations || []} onChange={handleFilterChange} />
                    {failed ? <LoadFailed text={t("audit.loadFailed")} onRetry={retry} />
                        : <AuditTable logs={auditLogs} loading={loading} filtered={filtered} pagination={pagination} onPageChange={handlePageChange} />}
                </>}
        </div>
    );
};
