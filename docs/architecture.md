# BT Tools page conventions

## Page structure

Keep each tool usable as a static page. Use HTML for the page structure, CSS for presentation and external JavaScript for behaviour. Load local script files after the markup in dependency order. Keep event handlers out of HTML. Register them in the page script. Package workers as local files and share model code with the main thread where applicable.

Use the dashboard as the navigation entry point. New tools should have a directory with an index page, a tool stylesheet and a script. Use replay-player/ and theme-editor/ for new links. The original viewer.html and theme.html files redirect existing bookmarks. Use relative links so the site also works under a subdirectory.

## Shared UI

- Load [base.css](../shared/base.css) before tool styles. Use the shared background, surface, edge, ink, muted, mint and control colours. Reserve mint for selected states and primary actions.
- Keep the brand link, page title, Tools menu and primary actions in the header. Use native buttons, labels and dialogs with visible keyboard focus. Check narrow layouts as well as desktop.
- Add a tool to the dashboard and the route list in [tools.js](../shared/tools.js). Use the shared Tools component for navigation and workspace access. Use [versions.js](../shared/versions.js) for editable drafts.
- Keep editor-specific controls in their own pages. Both map shells share [maps.css](../shared/maps.css) and [maps.js](../shared/maps.js). Their embedded tools expose file and map operations through the same interface.

## Data and maintenance

Use file pickers and downloads for exchange with BlockTanks. Keep original replay bytes intact. Use layered map data for handoffs and local editing. Only convert to game JSON at an explicit export boundary. Treat selected folders and browser drafts as separate stores.

Change map integration hooks in [the importer](../tools/import-maps.cjs). Regenerate and review the vendor files together with the source manifest. The importer extracts external scripts, model code and workers from the standalone sources. It never writes to the sibling repos.

Run `node --test` before shipping. Serve the root directory and run the [map](../tests/browser/map-check.html), [theme](../tests/browser/theme-check.html) and [history](../tests/browser/versions-check.html) checks when those features change. Verify that the dashboard, imported tools and player load without contacting the game site.
