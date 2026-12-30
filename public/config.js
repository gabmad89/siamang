// Runtime configuration regenerated from environment variables by docker-entrypoint.sh at container startup.
// Local development and deployments without the entrypoint use these empty defaults, leaving analytics disabled.
window.__RUNTIME_CONFIG__ = window.__RUNTIME_CONFIG__ || {};

// --- Automatic configuration backup (Utopia) ---
// On app start (and every 10 min) sends providers, API key, models and scripts to server.js,
// which saves them to infinite-canvas-config.json and backups/ inside the app folder.
// The key never leaves this computer. Restore: Settings → "Import settings" → pick the .json.
(function () {
    function backup() {
        try {
            var cfg = JSON.parse(localStorage.getItem("infinite-canvas:ai_config_store") || "null");
            if (!cfg || !cfg.state) return;
            var ps = JSON.parse(localStorage.getItem("infinite-canvas:prompt_source_store_v2") || '{"state":{}}').state || {};
            var data = {
                app: "infinite-canvas", version: 1, exportedAt: new Date().toISOString(),
                config: cfg.state.config, webdav: cfg.state.webdav,
                promptSources: { sources: ps.sources || [], schedule: ps.schedule || { enabled: false, intervalMinutes: 0 } },
            };
            fetch("/backup-config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data, null, 2) }).catch(function () {});
        } catch (e) {}
    }
    setTimeout(backup, 4000);
    setInterval(backup, 10 * 60 * 1000);
})();
