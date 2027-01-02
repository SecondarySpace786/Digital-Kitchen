# Test Copy for the Local Hub Pilot

A second TableOS with its **own address** and its **own empty database**. Nothing in it can reach real orders, guests or money.

```
LIVE                                   TEST COPY
Vercel project (today)                 Vercel project "tableos-pilot"
        |                                      |
Neon main branch                       Neon branch "pilot-local-hub"
  real restaurant                        database "tableos_pilot", empty
                                         role "pilot", exists only here
                                                 ^
                                       laptop Hub, phones, tablets
```

## 1. Why a separate project, not a preview of the live one

| Normal preview | Effect |
| --- | --- |
| Previews stand behind a **Vercel login** by default | The Hub and the kitchen screen cannot sign in there, so pairing **fails** |
| Previews can use the **live settings** | One missed setting, and the test writes into the **live database** |
| The address can change with each deployment | Paired devices belong to **one** address |

A separate project has a **fixed, public address** and starts with **no settings at all**.

## 2. What keeps the live restaurant safe

1. **Own database**, empty. No guest names, phone numbers or passwords are copied into it.
2. **Own role** `pilot`, made on the test branch only. The live database does not know it, so even a wrong address cannot open it.
3. **No keys** for e-mail, WhatsApp, payments, pictures or AI. Without keys nothing is sent or charged.
4. **No** `CRON_SECRET`: the daily jobs refuse to run.
5. `pnpm db:deploy` changes only the database that is **named** in `--confirm`.

## 3. Neon (owner)

1. Open the project, **Branches**, **New branch**: name `pilot-local-hub`, parent `main`. Set **automatic deletion** to off or 7 days, not 1 day.
2. **Select this branch** at the top. Check it before every further step.
3. **Roles**, new role `pilot`. Keep its password in your password manager.
4. **Databases**, new database `tableos_pilot`, owner `pilot`.
5. **Connect**: branch `pilot-local-hub`, database `tableos_pilot`, role `pilot`. Copy the **pooled** address.

> The branch also holds a hidden copy of the real data. The test copy never uses it. It serves only for section 7 and goes away with the branch.

## 4. Fill the empty database

In a **new** PowerShell window in the project folder. Paste the address when asked; it is not shown in the command history.

```powershell
$env:DATABASE_URL = Read-Host "Address of tableos_pilot"
```

```powershell
pnpm db:deploy
```

**Stop** unless the line `Database` says **tableos_pilot**. Three updates are waiting. Then, with the target it printed:

```powershell
pnpm db:deploy --confirm "<target>/tableos_pilot" --backup "not-needed-empty"
```

```powershell
pnpm db:check
```

It must say **OK**. Afterwards close this window.

## 5. Vercel (owner)

1. **Add New, Project**, import the same GitHub repository, name `tableos-pilot-` and a few random letters.
2. Framework **Next.js**, branch **main**: exactly the code of the live site.
3. Add these settings, for **Production** only:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the address from section 3 |
   | `AUTH_SECRET` | a **new** random value, never the live one |
   | `AUTH_TRUST_HOST` | `true` |
   | `AUTH_MODE` | `traditional` |
   | `NEXT_PUBLIC_APP_URL` | `https://` and the address of this project |

   A new random value:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

4. Add **nothing else**. Do **not** import the `.env` file: it belongs to the live restaurant.
5. **Deploy**. If the real address differs from `NEXT_PUBLIC_APP_URL`, correct it and deploy again.
6. Open the address in a **private window**. The TableOS start page must appear **without** a Vercel login.

Good to know: every push to `main` updates **both** projects. The address is public, so share it with the testers only.

## 6. Test restaurant and pilot

1. `/register`: restaurant **PILOT TEST**, an **own password**, used nowhere else.
2. Add **5 dishes** in 2 kitchen stations, **3 tables**, one **cashier** and one **waiter**.
3. Check that this restaurant is **empty** of real orders. If you see real ones, stop: the wrong database is connected.
4. Go on with the [laptop and pilot guide](../testing-guides/LAPTOP_HUB_PILOT_GUIDE.md) from section 2. The **address of TableOS** is the one of the test copy.

The pilot has **passed** when:

1. All **12** steps are ticked with one **Android** and one **iPhone**.
2. Every order is online **once**, with the right amount.
3. **Nothing** is waiting and nothing is lost after the restart of the laptop.
4. One **whole shift** ran without help.

## 7. Rehearse the live update (optional, recommended)

The branch still holds a **copy** of the live data. Updating that copy first shows what the live update will do.

1. Neon, **Connect**: branch `pilot-local-hub`, the **original** database and its role. The server name must **differ** from the live one.
2. In a new PowerShell window:

   ```powershell
   $env:DATABASE_URL = Read-Host "Address of the COPY on pilot-local-hub"
   ```

   ```powershell
   pnpm db:verify --save rehearsal.json
   ```

   ```powershell
   pnpm db:deploy
   ```

   ```powershell
   pnpm db:deploy --confirm "<target>" --backup "pilot-local-hub"
   ```

   ```powershell
   pnpm db:check
   ```

   ```powershell
   pnpm db:verify --against rehearsal.json
   ```

   ```powershell
   Remove-Item rehearsal.json
   ```

3. Expect **one** waiting update and **Unchanged** for every earlier record. The first `db:verify` reports the missing tables; that is normal, and it still saves the numbers.

The **live** update stays separate and needs its **own** approval.

## 8. Afterwards

1. **Synchronize now**, then remove the Hub: TableOS, Settings, Local Network, Local Hub, **Remove**.
2. Uninstall the Hub, or connect it to the live restaurant later. Remove the certificate from **all** devices if you uninstall.
3. Delete the Vercel project `tableos-pilot-…`.
4. Delete the Neon branch `pilot-local-hub`. Look at the **name** twice: `main` is the live restaurant.

## 9. Costs and limits

1. Neon **Free** allows **10 branches** and **100 compute hours** a month per project. The test shares those hours with the live database. The Hub keeps the database awake while it works, so **stop the Hub** when nobody tests.
2. The pilot needs no paid feature of Vercel. Your own plan decides what the project may be used for.
