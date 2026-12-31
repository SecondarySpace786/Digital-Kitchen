# Phase 08: Delivery, Riders and Live Tracking

How the system works. Test evidence and open points are in [PHASE_08_AUDIT_REPORT.md](PHASE_08_AUDIT_REPORT.md).

## 1. Big picture

```
 Customer page        Till (POS)
      \                  /
       v                v
  services/delivery/order.service.ts      zone, fee, time: always worked out on the server
                |
                v
   Order + Delivery + DeliveryJob
     |            |              |
  kitchen      rider step     delivery leg      three separate states, shown as one stage
     |            |              |
     +------------+--------------+
                  v
   lifecycle.service.ts  --> DeliveryEvent (history)
        |            |             |
   RiderCash    RiderEarning    alerts, loyalty, finance
        \            /
      RiderSettlement --> ledger
```

## 2. Where things live

1. **Pure rules** (no database): `lib/delivery/`
2. **Services**: `services/delivery/`
3. **Staff screens**: `features/delivery/hub/`
4. **Rider screens**: `features/rider/`
5. **Customer screens**: `features/delivery/public/`
6. **Map**: `features/delivery/map/DeliveryMap.tsx`, one component for all three
7. **Rules for the owner**: **Settings > Delivery**
8. **Database script**: `prisma/phase08.sql`, undo in `prisma/phase08.rollback.sql`

## 3. Before the script is applied

1. `services/delivery/ready.ts` checks if the **new tables** exist.
2. Without them the **old delivery screens keep working** and a notice asks for the script.
3. No **existing table** gets a new column, so the app runs before and after.

## 4. States

```
 Order    : waiting > confirmed > preparing > ready > served > completed (only when paid)
 Rider    : none > offered > accepted > at restaurant
 Delivery : waiting > picked up > on the way > arriving > delivered
                                       \
                                        failed > returning > returned > sent again or closed
```

1. The **17 stages** on screen are worked out from these three. Nothing stores a second truth.
2. A step that does not fit is **refused by the server**.
3. **Delivered is not paid.** An unpaid order stays open and a manager is told.

## 5. Price

```
 zone (or general rule) base fee
   + kilometres above the included ones, rounded up to the chosen step
   - free above an amount
   - loyalty benefit          the original fee stays on record
   = fee charged              saved with the order, never recalculated
```

1. **Zone types**: circle, drawn area, or area names. The highest **priority** wins.
2. The browser's price is only compared. A **difference is refused** and shown again.
3. **Staff** may set another fee with a reason, which is kept in the history.

## 6. Choosing a rider

1. **Left out**: off duty, on a break, full, over the cash limit, wrong zone, too far.
2. **Order**: distance to the restaurant, with each open delivery counted as **1.5 km** and one already going the same way as **1 km less**. An unknown position counts as **5 km**.
3. The **reason** is stored with every offer.
4. An offer that is **not answered in time** goes to the next rider. A late answer is refused.
5. **Modes**: manual, suggested, automatic.

## 7. Location

1. Sent only while the rider is **on shift**, has **agreed** and keeps the **page open**.
2. A customer sees the rider only when **their order is the next stop**.
3. Old positions are marked, never drawn as live. Trails are deleted after the set number of days.
4. Demo positions are stored as **DEMO** and labelled on the map.

## 8. Delivery code

1. Six digits, made from a **secret**, the order and a random value.
2. The database keeps only a **hash**. Riders never see the code.
3. **Wrong tries**, **age** and **number of new codes** are limited.

## 9. Rider money

```
 Cash of customers (rider owes)        Pay of the rider (restaurant owes)
   opening + collected - handed in       deliveries + tips + bonuses - deductions
                \                             /
                 settlement: both shown, never mixed
                 net only if the owner allows it
```

| Account | Meaning |
| --- | --- |
| **1210** | Customers' cash with riders |
| **2110** | Pay owed to riders |
| **6320** | Delivery pay (cost) |

1. Pay goes through a **settlement or payroll**, never both.
2. Whoever made a settlement **cannot approve** it when approval is on.
3. Every request has a **unique key**, so a repeated click books nothing twice.

## 10. Automatic work

1. Runs **after normal requests**: offers, expiry, scheduled orders, late warnings, emails.
2. `/api/cron/delivery` does the same and removes old positions and proofs.
3. Every step may be **repeated** without doing anything twice.

## 11. Settings for the server

| Name | Needed | Purpose |
| --- | --- | --- |
| `CRON_SECRET` | For the scheduled job | Protects `/api/cron/delivery` |
| `DELIVERY_MAP_TILE_URL` | No | Another map picture service |
| `DELIVERY_MAP_ATTRIBUTION` | With the one above | Text the map service asks for |
| `DELIVERY_ROUTING_URL` | No | Road distance (OSRM format) |
| `DELIVERY_GEOCODING_URL` | No | Address search (Nominatim format) |

## 12. Adding something

1. **A rule**: `lib/delivery/settings.ts`, then its field in `DeliverySettingsPanel.tsx`.
2. **A step**: `lib/delivery/stages.ts`, then `lifecycle.service.ts`.
3. **A pay model**: `lib/delivery/money.ts`.
4. **A map service**: change the environment names above, no code.
