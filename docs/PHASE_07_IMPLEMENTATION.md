# Phase 07: Loyalty and Marketing Automation

How the system works. Test evidence and open points are in [PHASE_07_AUDIT_REPORT.md](PHASE_07_AUDIT_REPORT.md).

## 1. Big picture

```
 QR table      Delivery page      POS
     \              |             /
      v             v            v
   services/loyalty/checkout.service.ts      one price calculation
                    |
                    v
          Order + OrderBenefit               what was used, and held
                    |
        paid AND served / delivered
                    v
   services/loyalty/order-loyalty.service.ts
        |           |            |
      points      stamps      LoyaltyEvent
        |           |            |
     ledger      vouchers     automations --> MarketingMessage --> email / WhatsApp / app
```

## 2. Where things live

1. **Pure rules** (no database): `lib/loyalty/`
2. **Loyalty services**: `services/loyalty/`
3. **Campaigns, automations, consent, sending**: `services/campaigns/`
4. **Staff screens**: `features/loyalty/`, `features/campaigns/`
5. **Customer screens**: `features/rewards/`
6. **Till**: `features/pos/RewardsModal.tsx`, `services/pos/rewards.service.ts`
7. **Program rules**: **Settings > Loyalty & Rewards**
8. **Database script**: `prisma/phase07.sql`, undo in `prisma/phase07.rollback.sql`

## 3. Points

1. **Balance**: `Customer.loyaltyPoints`. It never goes below zero.
2. **Ledger**: every change writes one `LoyaltyTransaction` and one `LoyaltyEntry` with type, before, after and a **unique key**. The key stops the same change from being booked twice.
3. **When**: points arrive when the order is **fully paid and finished**, not when it is placed.
4. **How many**: by default 10 per order, as before. The owner can switch to points for spending.
5. **Spending mode**: whole blocks, then the level multiplier, then rounded down. Shared tables count **each person's own share**.
6. **Refund**: a full refund takes earned points back and returns used points and vouchers. A partial refund keeps points for the part that was kept.
7. **Opening balance**: the first time a restaurant uses the new ledger, each existing balance is written down once. **No balance changes.**

## 4. Price order

```
 dishes at menu price
   - happy hour        (or the coupon, whichever saves more, if they may not combine)
   - level discount
   - coupon
   - vouchers and rewards
   - points
   - staff discount
   = discounted total  -> tax -> service charge -> delivery fee
```

1. The **server** always recalculates. A price that changed since it was shown is refused.
2. A **free dish** is a real order line at menu price with an equal discount, so the kitchen cooks it and stock and cost are counted.
3. **Service recovery** vouchers are booked as recovery, never as promotion.

## 5. Messages

1. **Consent** is per customer and channel. Only the customer can give it.
2. It is checked when people are chosen **and again right before sending**.
3. A message is marked before it is sent, so it is **never sent twice**. One interrupted halfway becomes **Failed** and waits for a person.
4. A **weekly limit** per customer holds promotions back.
5. **WhatsApp** promotions need a template approved by Meta with two body variables: name and message.
6. Targeting never reads **complaints, staff notes or allergies**.

## 6. Scheduler

1. `/api/cron/loyalty` runs **once a day** (free Vercel plan) and needs `CRON_SECRET`.
2. Orders and new members trigger automations **right after the response**.
3. **Campaigns > Run what is due** starts it by hand.
4. For exact send times, a scheduler that calls the same address more often is needed. **None was activated.**

## 7. Before the database update

1. `lib/table-check.ts` looks for the new tables, at most once a minute.
2. Until they exist, ordering and the **old points rule** keep working.
3. The new screens show **"One database step left"** and work within a minute after the update.
