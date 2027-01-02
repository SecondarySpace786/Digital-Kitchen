# Local Hub Architecture (Phase 11.5)

The **Local Hub** is a small program on one computer in the restaurant. It keeps tills, kitchen screens and waiters working **together** while the **internet** is away.

```
              internet up                         internet away
  devices ------------> cloud (TableOS)     devices --X--> cloud
     |                    ^                    |
     | (also connected)   | the Hub calls      | encrypted, inside the building
     v                    | the cloud          v
  Local Hub --------------+                 Local Hub --> printers
```

## 1. Three modes

| Mode | When | Who decides |
| --- | --- | --- |
| **Cloud Online** | The cloud answers | Always first choice |
| **Local Network Active** | No cloud, the Hub answers | Hub accepts, cloud records later |
| **Device Offline** | Neither answers | Phase 11 queue on the device |

1. `lib/offline/connection.ts` measures the **cloud**, `lib/local-hub/browser.ts` the **Hub**. `modeOf` combines both.
2. Restaurants **without a Hub** notice nothing: no request, no question from the browser.

## 2. Parts

| Part | Place |
| --- | --- |
| **Hub program** (Node, SQLite) | `local-hub/` |
| **Shared rules and messages** | `lib/local-hub/` |
| **Cloud side** | `services/local-hub/`, `app/api/local-hub/`, `app/api/local-network/` |
| **Screens** | `features/local-network/`, `app/offline/local/` |
| **Windows setup** | `local-hub/windows/`, `scripts/local-hub/` |

The Hub is one bundled file and uses only what **Node** brings along. It never holds the **database address** or any cloud secret except its own key.

## 3. One sale during an outage

```
till: save on device -> offer to Hub -> Hub: check, write to disk, THEN say "accepted"
                                          |-> kitchen screens (ticket stays until seen)
                                          |-> printer queue
                                          '-> waiting list --> cloud, same id --> ORD-...
```

1. The sale keeps **one id** on the device, in the Hub and in the cloud. The cloud records an id **once**, whoever sends it.
2. A sale has **one sender**. After the Hub accepts it, the device sends it itself only when the Hub was gone for **3 minutes**.
3. The steps on the receipt window are real: **Saved on this device**, **Accepted by the Local Hub**, **Shown on the kitchen screen**, **Online**.

## 4. Messages

1. One **secure WebSocket** per device (`wss://<hub>:7443/ws`), one numbered **event stream**.
2. A device that comes back always gets the **whole current board**, so nothing it missed can be lost.
   Kitchen and waiter steps are also kept **on the device** for 3 days, until the cloud has them. If a Hub is restored or replaced, they are repeated in their order.
3. Each change carries an **operation id**, so a repeated message has **one effect**.
4. Heartbeat, growing pauses between attempts, and all known addresses are tried in turn.

## 5. Synchronization

1. The Hub asks the cloud every **15 s** while people work, every **60 s** when idle, every **10 min** when nobody is there. New entries go at once.
2. Entries go in **order**. An entry waits for the one it depends on.
3. The cloud answers **done**, **later** or **review**. A review never blocks other entries, and neither does a **damaged** entry: it is kept and counted, and the rest goes on.
   An exchange that takes too long carries **half as much** the next time.
4. Cloud news replaces the Hub's copy, except where a local change still waits.

## 6. Security

1. **Device identity:** a P-256 key that cannot be exported from the browser. Each connection signs a fresh number, so old messages are useless.
2. **Pairing:** an 8-letter code, valid **5 minutes** and **once**, or approval by a manager. Wi-Fi alone proves nothing.
3. **Rights** come from the role in TableOS. A shared screen can **never** take money.
4. **Certificate:** each Hub makes its own authority (10 years). Its rules allow **private addresses only**, so it cannot imitate a website. The address certificate (397 days) **renews itself** 30 days before its end or when the address changes; devices notice nothing.
5. **Addresses** outside private networks are ignored in pairing codes, in the cloud and for printers.
6. **Control page** (`127.0.0.1:7442`) opens only on the Hub's computer.
7. **Secrets** are protected with Windows' own encryption. Passwords and PINs never reach the Hub.
8. **Backups** are encrypted with the recovery code (AES-256-GCM).
9. A **copied** or **replaced** Hub is refused by the cloud.

## 7. Cloud tables

`LocalHub`, `LocalHubPairing`, `LocalHubDevice`, `LocalHubOperation`, `LocalHubEvent`, `LocalHubSettings`. All were **added**; no earlier table changed. They are left out of restaurant backups, because a Hub's identity must not be copied.

## 8. Hub database (SQLite)

| Table | Holds |
| --- | --- |
| `orders`, `tables`, `requests` | What the screens show |
| `sales`, `operations` | What was accepted and what still has to reach the cloud |
| `answers`, `events` | Replies and events for repeated or missed messages |
| `devices`, `codes` | Paired devices, and fingerprints of codes |
| `printers`, `jobs` | Printers and the print queue |
| `logs`, `meta` | Activity and version |

It is written with full synchronization and checked at each start. A **damaged** file stops the Hub with a message; it is **never** replaced by an empty one.
