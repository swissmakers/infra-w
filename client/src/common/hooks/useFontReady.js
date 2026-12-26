import { useEffect, useState } from "react";

// a terminal measures its font only once, so one that comes with INFRA-W has to be loaded before
export const useFontReady = (font) => {
    const [loadedFont, setLoadedFont] = useState(() => (document.fonts.check(`16px ${font}`) ? font : null));

    useEffect(() => {
        let current = true;
        document.fonts.load(`16px ${font}`).catch(() => {}).then(() => current && setLoadedFont(font));
        return () => { current = false; };
    }, [font]);

    return loadedFont === font;
};
