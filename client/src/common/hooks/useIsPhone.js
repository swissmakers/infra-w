import { useSyncExternalStore } from "react";

const query = window.matchMedia("(max-width: 768px)");
const subscribe = (onChange) => {
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
};

export const useIsPhone = () => useSyncExternalStore(subscribe, () => query.matches);
