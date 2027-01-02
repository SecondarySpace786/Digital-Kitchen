# Local Hub Setup

For **owners** and whoever looks after the restaurant's computers.

## 1. What you need

1. One **Windows 10 or 11** computer (64-bit) that stays **on and awake** during opening hours.
2. The **staff network**, by cable if possible. Never the guest Wi-Fi.
3. A fixed address helps: reserve one for this computer in the **router** (DHCP reservation).

## 2. Install

1. Run **TableOS-Local-Hub-Setup**. It needs no administrator.
2. Two questions follow: **start with Windows**, and **one firewall rule** for this program (port **7443**, private networks, local devices only). Windows asks for an administrator for the rule only.
3. The Hub's page opens: `http://127.0.0.1:7442`. It works on this computer only.
4. Look at **This computer** on that page. It checks the **network type**, the **firewall**, **sleep**, **start with Windows**, the certificate and the **backup disk**, and says what to change.

> Until the setup file is **signed**, Windows shows "unknown publisher". Compare the **SHA-256** number with the one you were given before you continue.

## 3. Connect the Hub to TableOS

1. In TableOS: **Settings**, **Local Network**, **Local Hub**, **Connect a Hub**.
2. Type the **address of TableOS** and the **code** on the Hub's page.
3. Press **Show recovery code**, write it down and keep it **somewhere else**. A backup cannot be opened without it.

## 4. Pair the devices

The **owner** does this. A manager can too, once the owner gives that role the right to **manage settings**. The Hub's own page can also make codes and approve devices.

Do it **while the internet works**. Each device needs it **once**.

1. Open TableOS in the browser, or install it as an app. The device then keeps what it needs to open during an outage.
2. Trust the Hub's **certificate** (section 5).
3. Allow **local network access** when the browser asks.
4. **Settings, Local Network, Pair Device:** choose the kind, role and person, press **Make a code**.
5. Scan the **QR code** with the device, or type the code on its page `/offline/local`.
6. Press **Test Local Connection** on the device.

| Device | How it joins |
| --- | --- |
| Signed-in owner or manager | No code needed |
| Other signed-in staff | Code, or ask and wait for **approval** |
| Kitchen screen without sign-in | Always a **code** |

**Lost a device?** Settings, Local Network, Connected Devices, **Remove access**. This also works from home.

## 5. Certificate

The certificate lets the device check that it talks to **your** Hub. Download it in **Settings, Local Network, Local Hub**.

1. **Windows:** open the file, **Install certificate**, choose **Current user** (enough for Edge and Chrome), and place it in **Trusted Root Certification Authorities**. Close the browser completely and open it again.
2. **Android:** Settings, Security, More security settings, Encryption & credentials, Install a certificate, **CA certificate**.
3. **iPhone and iPad:** open it in Safari, install the profile in Settings, then switch it on under General, About, **Certificate Trust Settings**.
4. **Mac:** open it in Keychain Access and set it to **Always Trust**.

On the **Hub's own computer** it is one button: **Trust on this computer**. Windows asks once.

| Question | Answer |
| --- | --- |
| **When does it end?** | The address certificate renews itself. The trust on the devices lasts **10 years**; the date is under Settings, Local Network, **Security** |
| **The router gave the Hub a new address?** | Nothing to do. The certificate follows by itself |
| **Hub restored from a backup?** | Nothing to do. The backup holds the same authority |
| **New Hub without a backup?** | Every device installs the **new** certificate. Remove the old one |
| **Remove it** | Windows: `certmgr.msc`, Trusted Root Certification Authorities, delete **TableOS Restaurant Hub**. Phones: the same settings page as above |

Never click through a certificate **warning**, and never switch off security in a browser. If a warning appears, the certificate is not installed yet.

## 6. Browsers

| Browser | State |
| --- | --- |
| **Edge** and **Chrome** on Windows | Tested with a real Hub and its installed certificate |
| **Chrome** on Android | Same engine, **not tested** on a phone |
| **Safari** on iPhone, iPad, Mac | Built for it, **not tested**: needs a real device |
| **Firefox** | Not tested. Recent versions on Windows also use the certificates that you installed in Windows |

## 7. Network and router

```
router --cable-- Hub computer
   '--staff Wi-Fi-- tills, kitchen, waiters      guest Wi-Fi: kept apart
```

| Test says | Do this |
| --- | --- |
| **Not connected to any network** | Join the staff Wi-Fi |
| **Browser may not use the local network** | Allow it in the site settings, or in iPhone Settings, Privacy, Local Network |
| **Does not trust it yet** | Install the certificate; check that the Hub runs |
| **Nothing answers** | Same Wi-Fi? Switch off **AP isolation** or **client isolation** for the staff network. Set the Hub's network to **Private** in Windows |
| **Another restaurant's Hub** | Wrong Wi-Fi, or pair again after a new installation |

1. Nothing has to be **opened in the router** from outside. Do not forward port 7443.
2. Do not switch the **firewall** off. One rule for this program is enough.
3. The router and switch need **power** too. A small battery (UPS) keeps them and the Hub alive.

## 8. Printers

**Settings, Local Network, Printers, Add printer.**

| Kind | Use |
| --- | --- |
| **Network** | ESC/POS printer with its own address, usually port 9100 |
| **Windows** | USB or other printer that is installed on the Hub's computer |

1. Choose **58 or 80 mm**, and which **stations** or receipts it prints.
2. Press **Test print** and look at the paper.
3. **Accepted by the printer** means that it took the data. Only the paper proves that it came out.
4. **Uncertain** means that the connection broke while printing. The Hub **never repeats** such a job by itself. Look first, then press **Print again**; the paper says that it may be a second copy.

## 9. Backup and recovery

1. The Hub makes an encrypted backup **every hour**, and **every 5 minutes** while something has not reached the cloud. It keeps the newest **12**, one an hour for a day, and one a day for **14 days**.
2. Better: a folder on **another disk**. Choose it on the Hub's page under **Recovery**. If that disk is missing, the Hub goes on, uses its own folder and says so.
3. **New computer:** install the Hub, open its page, **Restore a backup**, type the recovery code. The data from before is kept beside it.
4. Windows protects the Hub's identity for **one Windows account**. The Hub's page names it. Always sign in with that account. Locking the screen is fine, **signing out stops the Hub**. After a change of account, restore a backup.
5. Entries that reached the cloud **after** the backup are recognised and not recorded twice.
6. **No backup?** Connect a new Hub. Everything that was online comes back. Only what had **not yet reached the cloud** is lost from the Hub; each device still has its own **sales** and **kitchen steps** for some days and hands them in by itself.

## 10. Update

1. Run the **new setup file** on the same computer. Data, devices and waiting entries stay.
2. Update at a quiet time. Devices reconnect by themselves.
   The setup makes a backup first, and **puts the old version back** if Windows blocks the change. An **older** setup file is refused.
3. Settings shows when a newer version exists.

## 11. Remove

1. Press **Synchronize now** and wait until nothing is waiting.
2. TableOS: **Settings, Local Network, Local Hub, Remove**.
3. Windows: Start menu, **Uninstall the Local Hub**, or Settings, **Apps**. The data folder is kept; delete it yourself when you are sure.

## 12. Publishing the setup file (for developers)

```
raise version -> hub:package -> hub:check -> sign -> upload over https -> set address -> deploy
```

1. Raise `version` in `lib/local-hub/release.ts`. Use **1.2.0** for new functions, **1.1.1** for repairs. Never publish two files with one version.
2. Build it on Windows. The program inside is the official **Node.js**, compared with its published checksum.

   ```powershell
   pnpm hub:package
   ```

3. Install, update, break and remove it in throwaway folders:

   ```powershell
   pnpm hub:check
   ```

4. **Sign** it with your own code-signing certificate, then make the checksum again. Keep the key in hardware or a signing service, never in the repository or in CI logs.

   ```powershell
   signtool sign /a /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 dist\local-hub\TableOS-Local-Hub-Setup-1.1.0.exe
   ```

   ```powershell
   Get-FileHash dist\local-hub\TableOS-Local-Hub-Setup-1.1.0.exe -Algorithm SHA256
   ```

5. Upload it where only you can write, for example a **GitHub release** named `hub-v1.1.0`. Publish the **SHA-256** beside it. Keep older versions.
6. Set `NEXT_PUBLIC_LOCAL_HUB_DOWNLOAD_URL` in Vercel to the **https** address of that one version, and deploy. Other addresses are ignored. Only then does Settings show a **download button**.
7. **Updates are never installed by themselves.** Settings and the Hub's page say that a newer version exists; a person runs the setup at a quiet time.

**Without a signing certificate** Windows SmartScreen warns about an unknown publisher. For a pilot, hand over the file and its SHA-256 yourself.
