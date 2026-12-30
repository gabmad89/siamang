import { Clapperboard, FileText, Images, Maximize2, PersonStanding, ScanFace, Settings2 } from "lucide-react";

// Image and Video were merged into the canvas (/image and /video redirect to /canvas);
// Avatar UGC (/ugc) and Motion (/motion) are added.
export const navigationTools = [
    {
        slug: "canvas",
        icon: Maximize2,
    },
    {
        slug: "ugc",
        icon: ScanFace,
    },
    {
        slug: "motion",
        icon: PersonStanding,
    },
    {
        slug: "timeline",
        icon: Clapperboard,
    },
    {
        slug: "prompts",
        icon: FileText,
    },
    {
        slug: "assets",
        icon: Images,
    },
    {
        slug: "config",
        icon: Settings2,
    },
] as const;

export type NavigationToolSlug = (typeof navigationTools)[number]["slug"];
