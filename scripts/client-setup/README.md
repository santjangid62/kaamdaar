# Client setup (one click)

Use this folder to set up Kaamdaar for a new client.

## Steps

1. Double-click `setup-client.cmd`.
2. Answer the questions: brand domain, MongoDB connection string, Admin email/password, Super Admin email/password, and Firebase keys.
3. The script writes `kaamdaar/.env.local` and generates strong random secrets.
4. Run `npm ci` and `npm run dev` in the project folder.

## Direct command (no questions)

```powershell
.\scripts\client-setup\setup-client.ps1 `
  -ClientName "Sharma Home Services" `
  -Domain "https://sharma.example.com" `
  -MongoUri "mongodb+srv://..." `
  -AdminEmail "admin@sharma.example.com" `
  -AdminPassword "StrongPass#123" `
  -InstallPackages
```

## What the script does

- Keeps old values and saves a backup of the old `.env.local`.
- Writes brand URL, database, logins, Firebase keys and AI key.
- Turns the local test OTP off, so the client gets the real OTP flow.
- Saves a short setup note in `docs/clients/`.

See `docs/CLIENT_HANDOVER_GUIDE.md` for the full handover checklist and the PDF guide.
