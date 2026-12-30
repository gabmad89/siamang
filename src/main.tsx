import React from "react";
import { createRoot } from "react-dom/client";
import "antd/dist/reset.css";
import "streamdown/styles.css";
import "./styles/globals.css";
import { RouterProvider } from "react-router-dom";

import { AppProviders } from "@/components/layout/app-providers";
import "@/i18n";
import { router } from "@/router";
import { registerUtopiaMedia } from "@/lib/media/trim-video";
import { installWebShim } from "@/lib/runtime/web-shim";
import { registerServiceWorker } from "@/lib/runtime/service-worker";

// Web version (iPhone/Android): local server routes resolved in the browser + installable offline app
installWebShim();
registerServiceWorker();

registerUtopiaMedia();

document.body.style.fontFamily = '"SF Pro Display","SF Pro Text","PingFang SC","Microsoft YaHei","Helvetica Neue",sans-serif';
// Route the page started on: the Timeline checks it to know whether it was opened directly or after navigating inside the app
window.__utopiaInitialPath = window.location.pathname;

createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
        <AppProviders>
            <RouterProvider router={router} />
        </AppProviders>
    </React.StrictMode>,
);
