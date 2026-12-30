// SIAMANG (formerly Utopia) — Electron main process.
// Starts the internal server (built app + download proxy + backup) and opens the window.
const { app, BrowserWindow, shell, Menu, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const { startServer, readVersionInfo, compareVersions } = require("./server");

// 1.9.138 · The app is called SIAMANG, but its data (canvases, settings, API key, images) still lives in the folder
// %APPDATA%\Utopia: if that changed, Electron would start with an empty profile and it would look like everything was lost.
app.setPath("userData", path.join(app.getPath("appData"), "Utopia"));
app.setName("SIAMANG");

const PORT = 47123; // fixed: browser storage (canvases, settings) is tied to the http://localhost:PORT origin
let mainWindow = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    app.quit();
} else {
    app.on("second-instance", () => {
        if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
    });
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 960,
        minHeight: 640,
        backgroundColor: "#0c0a09",
        title: "SIAMANG",
        autoHideMenuBar: true,
        titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
        webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }, // 1.9.140: the Timeline editor and the Director assembly keep working with the window behind other
    });
    mainWindow.loadURL(`http://localhost:${PORT}/canvas`);
    mainWindow.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
    mainWindow.webContents.on("will-navigate", (event, url) => {
        if (!url.startsWith(`http://localhost:${PORT}`)) { event.preventDefault(); shell.openExternal(url); }
    });
    mainWindow.on("closed", () => { mainWindow = null; });
}

function buildMenu() {
    const isMac = process.platform === "darwin";
    const template = [
        ...(isMac ? [{ role: "appMenu" }] : []),
        { role: "editMenu" },
        { role: "viewMenu" },
        { role: "windowMenu" },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
    const dataDir = app.getPath("userData");
    const bundledDist = path.join(__dirname, "dist");
    // Updates without an installer: Settings → Updates extracts the web-x.y.z.tgz package into userData/app/dist.
    // That copy is used if it is the same as or newer than the one bundled with the app; if the installer brings a newer version, it is discarded.
    const updateDir = path.join(dataDir, "app", "dist");
    const bundledVersion = readVersionInfo(bundledDist).version;
    let distDir = bundledDist;
    try {
        if (fs.existsSync(path.join(updateDir, "index.html"))) {
            if (compareVersions(readVersionInfo(updateDir).version, bundledVersion) >= 0) distDir = updateDir;
            else fs.rmSync(updateDir, { recursive: true, force: true });
        }
    } catch { distDir = bundledDist; }
    try {
        // Exports (canvas clips, indexes…): Documents/SIAMANG/Exports; if the old folder already exists
        // Documents/Utopia/Exports it is still used so files aren't split across two places.
        const legacyExport = path.join(app.getPath("documents"), "Utopia", "Exports");
        const exportDir = fs.existsSync(legacyExport) ? legacyExport : path.join(app.getPath("documents"), "SIAMANG", "Exports");
        await startServer({ port: PORT, distDir, dataDir, updateDir, bundledDir: bundledDist, bundledVersion, exportDir });
    } catch (err) {
        dialog.showErrorBox("SIAMANG", `Could not start the internal server on port ${PORT}.\n${err.message}`);
        app.quit();
        return;
    }
    buildMenu();
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
