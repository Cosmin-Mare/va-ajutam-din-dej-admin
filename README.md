# Vă ajutăm din Dej: admin

## Publishing

The site runs on Firebase App Hosting in `europe-west4`. Pushing to GitHub does not publish it. From this folder:

```bash
firebase deploy --only apphosting:vaajutam-admin --project vaajutamdindej-92a2d
```

It takes about five minutes. Server settings are in `apphosting.yaml`; the other values are in the Firebase console, under
App Hosting > Settings, and in Secret Manager. Nothing here is ever cached.
