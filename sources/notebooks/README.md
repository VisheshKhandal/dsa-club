# DSA Notes

The Phase 1 web application is in [`dsa-notes`](./dsa-notes/README.md). Your 18 source PDFs remain in this directory unchanged.

```powershell
cd dsa-notes
npm ci
npm run build
npm start
```

The library works without credentials. Configure accounts and MongoDB sync using `dsa-notes/.env.example` and the app README. Offline/PWA features require a production build on HTTPS or localhost.
