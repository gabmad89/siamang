import { createBrowserRouter, Navigate, Outlet } from "react-router-dom";

import UserLayout from "@/layouts/user-layout";
import AssetsPage from "@/pages/assets";
import CanvasPage from "@/pages/canvas";
import CanvasProjectPage from "@/pages/canvas/project";
import ConfigPage from "@/pages/config";
import MotionPage from "@/pages/motion";
import NotFound from "@/pages/not-found";
import PromptsPage from "@/pages/prompts";
import TimelinePage from "@/pages/timeline";
import UgcPage from "@/pages/ugc";

export const router = createBrowserRouter([
    {
        element: (
            <UserLayout>
                <Outlet />
            </UserLayout>
        ),
        children: [
            { path: "/", element: <Navigate to="/canvas" replace /> },
            // Image and Video now live inside the canvas: the old routes redirect there
            { path: "/image", element: <Navigate to="/canvas" replace /> },
            { path: "/video", element: <Navigate to="/canvas" replace /> },
            { path: "/ugc", element: <UgcPage /> },
            { path: "/motion", element: <MotionPage /> },
            { path: "/timeline", element: <TimelinePage /> },
            { path: "/assets", element: <AssetsPage /> },
            { path: "/prompts", element: <PromptsPage /> },
            { path: "/canvas", element: <CanvasPage /> },
            { path: "/canvas/:id", element: <CanvasProjectPage /> },
            { path: "/config", element: <ConfigPage /> },
        ],
    },
    { path: "*", element: <NotFound /> },
]);
