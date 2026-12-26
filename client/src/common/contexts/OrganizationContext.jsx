import { useCallback, useContext, useEffect, useState } from "react";
import { getRequest } from "@/common/utils/RequestUtil.js";
import { OrganizationContext, UserContext } from "@/common/contexts";

export const OrganizationProvider = ({ children }) => {
    const { user } = useContext(UserContext);
    const [organizations, setOrganizations] = useState([]);
    const [failed, setFailed] = useState(false);
    const [prevUser, setPrevUser] = useState(user);

    if (user !== prevUser) {
        setPrevUser(user);
        if (!user) setOrganizations([]);
    }

    const loadOrganizations = useCallback(() => getRequest("organizations")
        .then((result) => {
            setOrganizations(Array.isArray(result) ? result : []);
            setFailed(false);
        }).catch((error) => {
            console.error("Failed to load organizations", error.message);
            setFailed(true);
        }), []);

    useEffect(() => {
        if (user?.id) loadOrganizations();
    }, [user?.id, loadOrganizations]);

    return <OrganizationContext.Provider value={{ organizations, failed, loadOrganizations }}>{children}</OrganizationContext.Provider>;
};
