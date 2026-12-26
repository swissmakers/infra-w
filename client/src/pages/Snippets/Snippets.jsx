import "./styles.sass";
import { useState, useMemo } from "react";
import CommandList from "@/pages/Snippets/components/CommandList";
import CommandDialog from "@/pages/Snippets/components/CommandDialog";
import { ScriptHostPicker } from "@/pages/Snippets/components/ScriptHostPicker.jsx";
import IconInput from "@/common/components/IconInput";
import Button from "@/common/components/Button";
import PageHeader from "@/common/components/PageHeader";
import SelectBox from "@/common/components/SelectBox";
import TabSwitcher from "@/common/components/TabSwitcher";
import { mdiPlus, mdiAccount, mdiDomain, mdiMagnify } from "@mdi/js";
import { useTranslation } from "react-i18next";
import { useSnippets, useScripts, useOrganizations } from "@/common/contexts";

export const Snippets = () => {
    const { t } = useTranslation();
    const [kind, setKind] = useState("snippets");
    // id null adds a new one
    const [dialog, setDialog] = useState({ open: false, id: null });
    const [organizationId, setOrganizationId] = useState(null);
    const { allSnippets } = useSnippets();
    const { allScripts } = useScripts();
    const { organizations } = useOrganizations();
    const [search, setSearch] = useState("");
    const [scriptToRun, setScriptToRun] = useState(null);

    const query = search.trim().toLowerCase();
    const items = useMemo(() => (kind === "snippets" ? allSnippets : allScripts)
        .filter(item => (item.organizationId ?? null) === organizationId)
        .filter(item => !query || [item.name, item.description, item.command, item.content].some(text => text?.toLowerCase().includes(query))),
    [kind, allSnippets, allScripts, organizationId, query]);

    const organizationOptions = useMemo(() => [
        { value: null, label: t("snippets.page.personal"), icon: mdiAccount },
        ...organizations.map(org => ({ value: org.id, label: org.name, icon: mdiDomain })),
    ], [organizations, t]);

    return (
        <div className="snippets-page page-document">
            <PageHeader title={t("common.sidebar.snippets")} subtitle={t(`${kind}.page.subtitle`)}>
                <Button icon={mdiPlus} onClick={() => setDialog({ open: true, id: null })} text={t(`${kind}.page.add`)} />
            </PageHeader>

            <div className="snippets-toolbar">
                <TabSwitcher activeTab={kind} onTabChange={setKind} label={t("common.sidebar.snippets")}
                    tabs={["snippets", "scripts"].map(key => ({ key, label: t(`${key}.page.tab`) }))} />
                <div className="snippets-search">
                    <IconInput icon={mdiMagnify} type="search" value={search} setValue={setSearch}
                        placeholder={t("common.search")} aria-label={t("snippets.page.searchLabel")} />
                </div>
                <div className="organization-selector">
                    <SelectBox options={organizationOptions} selected={organizationId} setSelected={setOrganizationId} />
                </div>
            </div>

            {/* a filtered list would hide where reordered items land */}
            <CommandList kind={kind} items={items} filtered={Boolean(query)} onEdit={id => setDialog({ open: true, id })}
                onRun={kind === "scripts" ? setScriptToRun : undefined} organizationId={organizationId} />

            <ScriptHostPicker script={scriptToRun} onClose={() => setScriptToRun(null)} />
            <CommandDialog kind={kind} open={dialog.open} editId={dialog.id} organizationId={organizationId}
                onClose={() => setDialog(({ id }) => ({ open: false, id }))} />
        </div>
    );
};
