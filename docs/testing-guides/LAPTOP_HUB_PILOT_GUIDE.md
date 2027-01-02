# Laptop Hub and Pilot Guide

Turn **one Windows laptop** into the Local Hub, then test it with phones and tablets.

```
TableOS online (cloud)
        |  internet: may fail
     router ---- staff Wi-Fi ----+------------+-----------+
        |                        |            |           |
   laptop = LOCAL HUB         till        kitchen      waiter
```

## 1. Before you start

**Steps 1 and 2 come first. Without them the laptop cannot connect to TableOS.**

1. The **database update** has to be approved and applied: section 7 of the [audit report](../audit-reports/PHASE_11_5_AUDIT_REPORT.md#7-database-requirements).
2. The **new app version** has to be deployed **after** that.
3. Have ready: the laptop with its **charger**, a **USB stick**, one **Android phone**, one **iPhone** or iPad, and the **Wi-Fi password** of the staff network.
4. Free at least **5 GB** on drive C.

> Safer first round: a [test copy](../setup-guides/PILOT_TEST_COPY.md) with its own address and database. It replaces steps 1 and 2, and no real order can be touched.

## 2. Prepare the laptop

| Nr. | Do | Where |
| --- | --- | --- |
| 1 | Plug in the **charger** | It stays plugged in during opening hours |
| 2 | Sign in with the **Windows account** you will always use | The Hub belongs to this account |
| 3 | Set the network to **Private** | Settings, Network & internet, Wi-Fi, your network. Only on **your own** network |
| 4 | Sleep when plugged in: **Never** | Settings, System, Power & battery |
| 5 | Closing the lid when plugged in: **Do nothing** | Control Panel, Power Options, Choose what closing the lid does |
| 6 | Optional: reserve the laptop's **address** | Router, DHCP reservation |

You may **lock** the screen. Do not **sign out**: that stops the Hub.

## 3. Install the Hub

1. Check the file. This must print `274D4A3BF02D9F390176C9256E2B324A367B372E6403039C0493CED7A61F9ECD`:

   ```powershell
   (Get-FileHash dist\local-hub\TableOS-Local-Hub-Setup-1.1.1.exe).Hash
   ```

2. Open `dist\local-hub\TableOS-Local-Hub-Setup-1.1.1.exe`. Windows warns about an **unknown publisher**, because the file is not signed yet. Continue only if the number matched.
3. **Start with Windows?** Yes.
4. **Let devices reach the Hub?** Yes. Windows asks for an **administrator**. You approve **one** rule: this program, port **7443**, private networks, devices in your own network.
5. The Hub's page opens: `http://127.0.0.1:7442`.

## 4. Connect it to your restaurant

1. TableOS as **owner**: Settings, Local Network, Local Hub, **Connect a Hub**. A code appears.
2. On the Hub's page type the **address of TableOS** and the **code**, then **Connect**.
3. Press **Show recovery code**. Write it on **paper** and keep it away from the laptop.
4. Put the **USB stick** in and choose a folder on it as the **backup folder**.
5. Press **Trust on this computer**. Windows shows a **Security Warning** for **TableOS Restaurant Hub**. Yes means: programs of **your account** trust this Hub, for private addresses only.
6. Close Edge and Chrome completely and open them again.
7. Under **This computer** there should be no more warnings.

## 5. Connect the phones

Do this **with internet**, once per device, on the **staff Wi-Fi**.

1. Laptop: Settings, Local Network, **Pair Device**. Choose the kind, role and person, then **Make a code**. It works **once**, for **5 minutes**.
2. Phone: scan the **QR code**. The page opens.
3. Install the **certificate** when the page asks:

   | Device | Steps |
   | --- | --- |
   | **Android** | Download it. In Settings search for **CA certificate**, install, choose the file |
   | **iPhone, iPad** | Use **Safari**. Download it, then Settings, **Profile downloaded**, Install. Then General, About, **Certificate Trust Settings**: switch it on |

4. Close the browser completely, open the page again.
5. **Allow** access to the local network when asked.
6. Give the device a name and press **Connect this device**. If the code has ended, make a new one.
7. Press **Test Local Connection**. It should say **The Local Hub answers**.
8. Add the page to the **home screen** and open it **once** from there with internet.

If a **certificate warning** stays, stop. Never skip it.

## 6. The pilot test

Quiet hour, test orders only. Unplug the **internet cable of the router**. The **Wi-Fi stays on**.

| Nr. | Do | Expect | OK |
| --- | --- | --- | --- |
| 1 | Unplug the internet, wait one minute | **Local Network Active** (blue) everywhere | |
| 2 | Till: order for a table, **Send** | On the kitchen screen within a second | |
| 3 | Kitchen: **Start cooking**, **Ready** | Waiter's phone: **food ready** | |
| 4 | Close and reopen the app on each phone | It opens and reconnects | |
| 5 | Lock a phone for 5 minutes, unlock it | It catches up by itself | |
| 6 | Take **cash** for one order | Receipt: **OFFLINE RECEIPT — PENDING CLOUD SYNCHRONIZATION** | |
| 7 | Restart the laptop and sign in | All orders are there, devices return | |
| 8 | Walk to the farthest table | Still connected | |
| 9 | Plug the internet in | **Synchronizing**, then **Cloud Online** (green) | |
| 10 | Compare the orders online | Each one **once**, right amount, right status | |
| 11 | Settings, Local Network, **Synchronization** | Nothing waiting, nothing to review | |
| 12 | **Remove access** for one phone | It is out at once | |

Afterwards **cancel or refund** the test orders in TableOS. Then repeat during a **whole shift** before you rely on it.

## 7. If something goes wrong

| You see | Do |
| --- | --- |
| Phone: **Nothing answers** | Same Wi-Fi? Network **Private**? Switch off **AP isolation** for the staff network |
| **Does not trust it yet** | Repeat the certificate step, close the browser completely |
| **Action Required** (red) | Settings, Local Network, **Synchronization**: a manager decides |
| The Hub's page does not open | Start menu, **TableOS Local Hub** |
| Nothing helps | Plug the internet in. TableOS works online **without** the Hub |

Write down the **time**, the **device** and the **words on the screen**. **Save diagnostics** on the Hub's page holds no passwords.

## 8. Undo everything

1. **Synchronize now**, until nothing is waiting.
2. TableOS: Settings, Local Network, Local Hub, **Remove**.
3. Windows: Settings, Apps, **TableOS Local Hub**, Uninstall. Yes to removing the firewall rule.
4. Remove the certificate: `certmgr.msc`, Trusted Root Certification Authorities, **TableOS Restaurant Hub**. On phones: the same settings page as in section 5.
5. Set sleep, lid and network back if you want.
