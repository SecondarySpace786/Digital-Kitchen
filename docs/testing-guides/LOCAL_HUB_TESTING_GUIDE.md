# Local Hub Testing Guide

## 1. Automatic tests

| Command | What it does |
| --- | --- |
| `pnpm test` | Rules, messages, paper, diagnosis, connection light |
| `pnpm test:hub` | Starts a **real Hub process** and connects clients that really check its certificate |
| `pnpm hub:check` | Installs, updates, breaks and removes the packaged Hub in throwaway folders |
| `pnpm secrets` | Looks for passwords and keys in the files |

`pnpm test:hub` needs `BACKUP_TEST_DATABASE_URL` with the address of an **empty local test database** whose time zone is **UTC**. Never use a shared one. Any address outside this computer is **refused**.

| File in `tests/integration/` | Covers |
| --- | --- |
| `local-hub.itest.ts` | Orders, stations, cash, lost answers, two tills, two restaurants, revoked devices |
| `local-hub-care.itest.ts` | Simulated printers, backup, damaged file, install, update, uninstall |
| `local-hub-outage.itest.ts` | What online customers are told |
| `local-hub-recovery.itest.ts` | Table T-08 with five stations, slow cloud, lost backup disk, restored and replaced Hub |
| `local-hub-conflicts.itest.ts` | Three sale routes compared, cash conflicts, scenarios A, D, E, F, G, damaged entries, real network address |
| `local-hub-load.itest.ts` | Speed with up to 20 simulated devices and 500 waiting sales |

## 2. Test in the restaurant

Use a **quiet hour** and a **test order** that you cancel afterwards. Unplug only the **internet cable of the router**. The Wi-Fi stays on.

| Nr. | Do | Expect |
| --- | --- | --- |
| 1 | Unplug the internet | Within about half a minute: **Local Network Active** (blue) on till, kitchen and waiter |
| 2 | Send a table order from the till | The kitchen shows it; the till ticks **Shown on the kitchen screen** |
| 3 | Order with dishes from two stations; finish one | The waiter reads that a **part** is ready. The order is ready only after both |
| 4 | Mark it ready | The waiter's phone shows **The food is ready** |
| 5 | Close the kitchen tablet, send an order, open it | The ticket is there |
| 6 | Take cash | The receipt says **OFFLINE RECEIPT — PENDING CLOUD SYNCHRONIZATION** |
| 7 | Restart the Hub's computer | Everything is there again; devices reconnect |
| 8 | Switch a phone to flight mode | **Device Offline** (orange) |
| 9 | Close and reopen the app on each device | It opens without internet |
| 10 | Plug the internet in | **Synchronizing** (purple), then **Cloud Online** (green). Orders appear **once** |
| 11 | Compare cash | Settings, Local Network, **Synchronization**: nothing waiting; the drawer matches the till report |

## 3. Needs real devices

These could **not** be tested on a developer's computer:

1. **Android** phones and tablets, **iPhone** and **iPad**, including the certificate steps.
2. Real **thermal printers** (58 and 80 mm, network and USB).
3. The restaurant's own **router** and Wi-Fi, with walls and distance.
4. The setup questions for the **firewall** and **start with Windows**.
5. A full **shift** of many hours, and a real **power cut**.
