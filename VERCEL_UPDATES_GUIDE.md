# Update and deployment hosting

The central API is deployed to the Vercel project `northstar-awfar-service` at
`https://northstar-awfar-service.vercel.app`. Add its production environment
variables in the Vercel dashboard and redeploy after changing them.

Windows installers are published as GitHub Releases in
`abdallahqatorient-pixel/Northstar`. The installer is about 118 MB, above
Vercel's 100 MB per-file upload limit, so installer assets must not be deployed
to Vercel. `electron-updater` reads the GitHub Releases configured in
`package.json`.

To publish a release locally, run `deploy-full.bat`. It updates the version,
builds the installer, pushes the source changes, and publishes the installer,
block map, and updater metadata to the matching GitHub Release. Alternatively,
run the **Publish Windows Release** workflow manually from GitHub Actions.

The Vercel production service requires `MONGODB_URI`, `MONGODB_DB`,
`AWFAR_PLATFORM_API_TOKEN`, `AI_SUPPORT_ENCRYPTION_KEY`, `SMTP_HOST`,
`SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SERVER_URL`,
and `API_Filess_Server`. Add secret values directly in Vercel; never commit them
or send them in chat.
