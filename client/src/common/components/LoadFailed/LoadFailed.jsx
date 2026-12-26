import { useTranslation } from "react-i18next";
import Button from "@/common/components/Button";
import "./styles.sass";

export const LoadFailed = ({ text, onRetry }) => {
    const { t } = useTranslation();
    return <div className="load-failed" role="alert">
        <p>{text}</p>
        <Button type="secondary" text={t("common.actions.retry")} onClick={onRetry} />
    </div>;
};
