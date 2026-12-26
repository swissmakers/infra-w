import { useEffect, useRef } from "react";
import "./styles.sass";
import Icon from "@mdi/react";

const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export const TabSwitcher = ({ tabs, activeTab, onTabChange, label }) => {
    const listRef = useRef(null);

    useEffect(() => {
        const list = listRef.current;
        const tab = list.querySelector('[aria-selected="true"]');
        if (tab) list.scrollLeft = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
    }, [activeTab]);

    const move = (event, index) => {
        const step = STEPS[event.key];
        if (!step) return;
        event.preventDefault();
        const next = (index + step + tabs.length) % tabs.length;
        onTabChange(tabs[next].key);
        listRef.current.children[next]?.focus();
    };

    return (
        <div className="tab-switcher" role="tablist" aria-label={label} ref={listRef}>
            {tabs.map((tab, index) => (
                <button type="button" role="tab" key={tab.key} aria-selected={activeTab === tab.key}
                    tabIndex={activeTab === tab.key ? 0 : -1} className={`tab-switcher-tab${activeTab === tab.key ? " active" : ""}`}
                    onClick={() => onTabChange(tab.key)} onKeyDown={event => move(event, index)}>
                    {tab.icon && <Icon path={tab.icon} />}
                    <span>{tab.label}</span>
                    {tab.count > 0 && <span className="tab-switcher-count">{tab.count}</span>}
                </button>
            ))}
        </div>
    );
};
