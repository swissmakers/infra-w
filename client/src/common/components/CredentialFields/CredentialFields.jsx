import { useTranslation } from "react-i18next";
import { mdiAccountCircleOutline, mdiFileUploadOutline, mdiLockOutline } from "@mdi/js";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";

// user name plus password or key; stored: a secret is saved already and stays when the field is left empty
export const CredentialFields = ({ id, value, onChange, authTypes, stored, children }) => {
    const { t } = useTranslation();
    const { username, authType, password, passphrase } = value;
    const secret = { type: "password", icon: mdiLockOutline, autoComplete: "new-password", placeholder: stored ? t("common.hints.keepStored") : undefined };

    return <>
        <div className="form-columns">
            <FormField label={t("common.labels.username")} htmlFor={`${id}-username`}>
                <IconInput id={`${id}-username`} icon={mdiAccountCircleOutline} autoComplete="off" value={username || ""} setValue={username => onChange({ username })} />
            </FormField>
            <FormField label={t("common.credentials.authentication")} htmlFor={`${id}-auth`}>
                <SelectBox id={`${id}-auth`} selected={authType} setSelected={authType => onChange({ authType })}
                    options={authTypes.map(type => ({ value: type, label: t(`common.credentials.types.${type}`) }))} />
            </FormField>
        </div>
        {authType === "password" && <FormField label={t("common.labels.password")} htmlFor={`${id}-password`}>
            <IconInput id={`${id}-password`} value={password || ""} setValue={password => onChange({ password })} {...secret} />
        </FormField>}
        {authType === "ssh" && <div className="form-columns">
            <FormField label={t("common.credentials.sshKey")} htmlFor={`${id}-key`}>
                <IconInput id={`${id}-key`} type="file" icon={mdiFileUploadOutline} onChange={event => event.target.files[0]?.text().then(sshKey => onChange({ sshKey }))} />
            </FormField>
            <FormField label={t("common.credentials.passphrase")} htmlFor={`${id}-passphrase`}>
                <IconInput id={`${id}-passphrase`} value={passphrase || ""} setValue={passphrase => onChange({ passphrase })} {...secret} />
            </FormField>
        </div>}
        {children}
    </>;
};
