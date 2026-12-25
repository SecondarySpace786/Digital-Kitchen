# Backup, Restore and Migration

Lives in **Settings → Data Backup & Restore**. Only an active **OWNER** can create, download, restore or delete backups. Managers can export the **orders CSV**.

## 1. How it fits together

```
 Database ──snapshot──▶ Backup file ──encrypt──▶ Private storage
 (one consistent read)   zip / json    server key   Cloudinary or .backups/
                              │
                   download (+ your password)
                              │
                              ▼
 Upload ──▶ Verify ──▶ Preview ──▶ Restore (one transaction) ──▶ Verify rows
```

## 2. Setup

1. **`BACKUP_ENCRYPTION_KEY`**: a long random value that encrypts stored backups and signs files. Falls back to `AUTH_SECRET`. **Set it before the first backup and never lose it.**
2. **Storage**: with the `CLOUDINARY_*` variables set, backups are stored as private (`authenticated`) raw files. Otherwise they go to `.backups/`, which only works on a server with a persistent disk.
3. **`CRON_SECRET`**: required for automatic backups.
4. **`BACKUP_STORAGE=local`** and **`BACKUP_STORAGE_DIR`** (optional): force local storage and choose its folder.

**Changing the key** makes older stored backups unreadable and older unprotected files untrusted. Keep a password-protected download as your independent copy.

## 3. File formats

| Format | Contents | Use for |
| :-- | :-- | :-- |
| **Complete `.zip`** | records, settings, images, manifest, checksums, report | full recovery |
| **Data `.json`** | records and settings | data only |
| **Orders `.csv`** | orders | spreadsheets; cannot be restored |

A protected download ends in `.enc`.

## 4. Restoring

1. Upload a file or pick one from **Backup History**.
2. **Validate & preview**: integrity, counts and conflicts. Nothing is written.
3. Pick a mode:
   - **Merge**: adds what is missing and keeps newer records.
   - **Complete**: replaces business records, after an automatic **safety backup**.
   - **Selective**: chosen modules plus what they depend on.
   - **Move to this account**: brings another owner's data in.
4. Confirm. A failed restore changes nothing.

A restore never sends email or WhatsApp, creates kitchen tickets or charges anyone.

## 5. Moving to another owner account

1. **Owner A** downloads a **password-protected** Complete backup.
2. **Owner B** signs in to their own workspace and uploads it.
3. B enters the backup password and their own account password, and confirms authorization.
4. B checks **bank and wallet destinations** before activating them.
5. B **reinvites staff** (restored inactive), reconnects integrations and **reprints QR codes**.

B's login, PIN and subscription are never changed. A's workspace is untouched.

## 6. Automatic backups

1. Set the schedule in the panel, in the **restaurant's timezone**.
2. [vercel.json](vercel.json) calls `/api/cron/backups` once a day at **22:00 UTC** with `CRON_SECRET`.
3. A due backup runs at the **next cron call**, so it can be up to 24 hours after the chosen time. A more frequent cron needs a paid Vercel plan or an external scheduler.

## 7. Recovery without the app

Requires only Node.js:

```bash
BACKUP_SECRET='your password' node scripts/decrypt-backup.mjs restored.zip backup.zip.enc
```

For files copied straight from storage, use the **server key** as `BACKUP_SECRET` and list the `.p000`, `.p001` … parts in order.

**A forgotten backup password cannot be recovered.**

## 8. Never in a backup

1. Database URLs, API keys and provider secrets.
2. Password and PIN hashes, sessions and cookies.
3. Card data.
4. Subscription tier and status, and the workspace address (slug).

## 9. Limits

1. Uploads up to **150 MB**, **400 MB** unpacked, **500,000** records.
2. Serverless functions stop after about **300 seconds**, and archives are built in memory.
3. Selective restore still needs the records its modules depend on.

## 10. Tests

```bash
pnpm test
BACKUP_TEST_DATABASE_URL='postgres://…localhost…' pnpm test:backup
```

Use a **local** database only, for example `pnpm exec prisma dev`.
