# Phase 11.5: Status and Release Checklist

State of **2 January 2027**, commit `ec9f0b8` plus the repairs listed in section 2. Nothing here has been applied to the live database.

## 1. Status

**Done** = seen working. **Pending** = known to be missing. **Unverified** = nobody has shown it yet.

| Nr. | Item | State | Evidence |
| --- | --- | --- | --- |
| 1 | **Git** | Done | `main` equals GitHub at `ec9f0b8`; the repairs of section 2 are not committed |
| 2 | **Hub and setup file** | Done | Version **1.1.1**, 15 of 15 setup checks, also as an update from 1.1.0 |
| 3 | **Vercel** | Live site **done**, preview **unverified** | GitHub reports each push to `main` as deployed. The live site answers on the Hub's addresses, so it **already runs the Hub code** |
| 4 | **Neon pilot database** | Unverified | Only a plan exists here: [PILOT_TEST_COPY.md](../setup-guides/PILOT_TEST_COPY.md) |
| 5 | **Six tables in the pilot** | Unverified | Follows from 4 |
| 6 | **Six tables in production** | **Pending, confirmed missing** | Read-only `pnpm db:check`: 6 tables, 10 indexes, 15 keys missing; nothing else |
| 7 | **Phones and second computer** | Pending | No test with a real device is on record |
| 8 | **Hub on a real laptop, real printer** | Pending | Not installed on the development laptop; printers were simulated |
| 9 | **Certificate** | Done | Trusted, used in Edge and Chrome, removed. None left in Windows |
| 10 | **Signing, hosting, download button** | Pending | Unsigned, not hosted, so Settings shows no button |
| 11 | **Synchronization without duplicates** | Done in tests | 62 Hub tests with real processes; not with real devices |
| 12 | **CI** | **Failing** | 5 of 7 jobs pass, 2 fail on all three runs. See section 2 |
| 12 | **Pre-commit check** | Pending | Written, but **not switched on** in the development copy |
| 13 | **Standalone restore tool** | Pending | See section 3 |
| 14 | **Production backup** | **Out of date** | See section 3 |
| 15 | **Known limits** | Listed | Section 10 of the [audit report](./PHASE_11_5_AUDIT_REPORT.md#10-remaining-limitations) |

**Until the tables exist** the live site treats the Hub as not set up. Table and delivery orders check for that first and go on as usual.

## 2. Repaired in this review

| What was wrong | Effect | Proof of the repair |
| --- | --- | --- |
| Setup, Hub and uninstaller inherited the module path of **PowerShell 7** | Installing from a PowerShell 7 window failed. This is why `windows-hub` is red | Same error reproduced, then 15 of 15 under the same conditions |
| A printer that **closed the connection before confirming** counted as printed | A kitchen ticket could be missing unnoticed | New test: failed before, passes now. The job now says **uncertain**, and a person looks |
| Pairing text said that everybody can ask without a code | Only **signed-in** staff can | Text |
| Certificate help suggested **Local machine** | That needs an administrator; **Current user** is enough | Text, tried in Edge and Chrome |
| The pre-commit file was not executable | Git skips it on Mac and Linux | File mode |

**Open question:** the second red job, `integration (2)`, runs on Linux. Its log needs a GitHub sign-in. The printer fault is the **likely** cause, because Linux closes connections in exactly that way. Only the next run can prove it.

## 3. Backups

1. The newest full copy on the development computer is from **1 January 2027, 12:42 UTC**. It opens with the key in `.env`, and its note says it was restored as a test.
2. It is **older** than the database update of 21:19 UTC that day, and older than the last order. **Do not rely on it** for this release.
3. Branches in Neon could not be seen without a sign-in.

| Tool in the project | Restores | Needs the running app |
| --- | --- | --- |
| Settings, **Data Backup & Restore** | One restaurant | Yes |
| `scripts/decrypt-backup.mjs` | Nothing, it only **opens** a backup | No |
| Hub command `restore` | The **Hub's** own data | No |
| **Neon backup branch** | The whole database | No |

**Missing:** a program that puts a full `.tosbk` copy back into a database. Until there is one, the **Neon branch** is the way back.

## 4. Release steps

```
backup branch -> save numbers -> preview -> apply -> check -> compare
      -> commit and push -> CI green -> Vercel live -> look at the site
                                  '-> setup file: pilot by hand, later signed + hosted
```

A push to `main` **deploys the live site**. So the database comes first.

### Step 1: Fresh backup

1. Choose a **quiet hour**.
2. Neon, project `plain-sunset-02251536`, **Branches**, **New branch**. Parent: the live branch `br-frosty-mouse-biwjrv77`. Name: `before-phase-11-5`. Data: **current**. Automatic deletion: **off**.
3. App, Settings, **Data Backup & Restore**: download a **Complete** backup with a password. Keep it outside this computer.

### Step 2: Save the numbers and preview

```powershell
pnpm db:verify --save before.json
```

It ends with an error, because the tables are still missing. The file is written all the same.

```powershell
pnpm db:deploy
```

**Stop** unless it shows all three: server `ep-steep-king-bi4huevw`, database `neondb`, waiting **only** `20270103090000_add_local_hub`.

### Step 3: Apply the six tables

```powershell
pnpm db:deploy --confirm ep-steep-king-bi4huevw/neondb --backup before-phase-11-5
```

It only **adds**. If it stops, it is undone completely.

### Step 4: Check the database

```powershell
pnpm db:check
```

It must say **OK**.

```powershell
pnpm db:verify --against before.json
```

Only orders and sign-ins made in the meantime may differ. Then:

```powershell
Remove-Item before.json
```

**Way back:** [DATABASE_WORKFLOW.md](../database/DATABASE_WORKFLOW.md), section 5.

### Step 5: Environment variables in Vercel

| Variable | Needed |
| --- | --- |
| `DATABASE_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST`, `AUTH_MODE` | Yes, set already if the site works today |
| `NEXT_PUBLIC_APP_URL` | Yes: the **https** address of the live site, not `localhost` |
| `BACKUP_ENCRYPTION_KEY` | Yes. Never change it: older backups would stay closed |
| `CRON_SECRET` | Yes, for **automatic backups** and daily jobs. Without it they refuse to run |
| `NEXT_PUBLIC_LOCAL_HUB_DOWNLOAD_URL` | **Not yet.** Only after step 9 |

The Hub needs **no** new variable. A changed value works only after a new deployment.

### Step 6: Commit and push

Switch the pre-commit check on, once per computer:

```powershell
node scripts/install-hooks.mjs
```

```powershell
git add -A
```

```powershell
git status
```

`before.json` and `.env` must **not** be listed. Commit, then:

```powershell
git push origin main
```

### Step 7: CI and Vercel

1. GitHub, **Actions**: all **seven** jobs green. If `integration (2)` is red, open its log and look for the lines with a cross.
2. Vercel, **Deployments**: the new commit is **Ready** and marked **Production**.
3. Trouble on the site: Vercel, the previous deployment, **Instant Rollback**. The new tables do not disturb the older version.

### Step 8: Look at the live site

1. Sign in. Open the dashboard, till, kitchen and orders.
2. Take **one** test order through to payment. **Cancel or refund** it the normal way.
3. Settings, **Local Network** opens without a setup notice and offers **Connect a Hub**.
4. Vercel, **Logs**: no new errors for 30 minutes.
5. Next day: a new automatic backup is in **Backup History**.

### Step 9: Setup file

1. **Pilot:** copy `dist/local-hub/TableOS-Local-Hub-Setup-1.1.1.exe` by USB stick. Its SHA-256 is `274D4A3BF02D9F390176C9256E2B324A367B372E6403039C0493CED7A61F9ECD`. Windows warns about an **unknown publisher**; compare the number first.
2. **General release:** sign, upload, set the address, deploy: section 12 of [LOCAL_HUB_SETUP.md](../setup-guides/LOCAL_HUB_SETUP.md).

### Step 10: Real test

Follow [LAPTOP_HUB_PILOT_GUIDE.md](../testing-guides/LAPTOP_HUB_PILOT_GUIDE.md): Android, iPhone, each real printer, internet cable out, Hub restarted, one **whole shift**. Cash must match, and each order exists **once**.

## 5. Verdict

**NOT READY TO CLOSE.** The programming is complete. Phase 11.5 closes when all of these are true:

1. The six tables are in the **live database**, and `pnpm db:check` says **OK**.
2. **CI is green.**
3. The pilot with **real phones and printers** is passed.
4. The setup file is **signed and hosted**, or you decide in writing to hand it out yourself.
