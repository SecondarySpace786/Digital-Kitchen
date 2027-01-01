# Database Audit, 2 January 2027

## 1. Result

1. The live database had **62 of 135** tables. It stopped at **Phase 05**.
2. Nothing was broken: no wrong types, no lost columns, no orphaned records, ledger **balanced**.
3. One migration adds everything that is missing. It was rehearsed on copies and is **not applied** to live.

## 2. Missing, by phase

| Phase | Tables | Names |
| --- | --- | --- |
| Sidebar favourites | 1 | NavigationPreference |
| **06 / 06.5** Customers, complaints, recovery | 18 | GuestParticipant, SharedCartItem, OrderItemShare, PaymentShare, PaymentRefund, ServiceRequestDetail, ContactVerification, CustomerSession, ReviewScreening, CustomerPreference, CustomerRecognition, ComplaintCategory, Complaint, StaffAlert, ComplaintEvent, ComplaintAttachment, ServiceRecovery, ComplaintFollowUp |
| **07** Loyalty and marketing | 23 | LoyaltyProgram, MembershipLevel, Membership, MembershipEvent, LoyaltyEntry, LoyaltyReward, LoyaltyOffer, LoyaltyPurchase, Voucher, OrderBenefit, StampCard, StampEvent, Referral, MarketingConsent, MarketingConsentEvent, CustomerSegment, MessageTemplate, Campaign, Automation, AutomationRun, LoyaltyEvent, MarketingMessage, LoyaltyJob |
| **08** Delivery and riders | 15 | DemoRides, DeliveryConfig, DeliveryZone, DeliveryJob, DeliveryAssignment, DeliveryEvent, DeliveryCode, DeliveryProof, RiderProfile, RiderLocation, DeliveryTrackPoint, RiderSettlement, RiderCash, RiderEarning, CustomerAddress |
| **09** Analytics | 8 | AnalyticsSettings, SavedReport, BusinessTarget, SavedScenario, BusinessAlert, ReportSchedule, ReportRun, ReportExport |
| **09.5** Repeat protection | 2 | RequestKey, RateLimit, and 13 indexes on existing tables |
| **10** AI assistant | 4 | AiSettings, AiConversation, AiMessage, AiAction |
| **11** Offline and order numbers | 2 | IssuedOrderNumber, OfflineSale |

Also missing: **172 indexes**, **195 keys and links**, **48 real-time triggers**, and the current version of the real-time function.

Missing columns on existing tables, enums, wrong types and wrong defaults: **none**.

## 3. Why it happened

1. Each phase shipped a SQL file to be run **by hand**. The files after Phase 05 were never run on live.
2. The app keeps working without its newer tables, so nobody noticed.
3. Prisma Migrate kept **no record**, so nothing could say what was missing.

## 4. The repair

`prisma/migrations/`

1. `0_baseline`: the structure live has today. On live it is only **recorded**, not run.
2. `20270102120000_add_phases_06_to_11`: adds the rest in **one transaction**. It waits at most 5 seconds for a busy table, then stops and undoes itself.

## 5. Rehearsal

| Database | Result |
| --- | --- |
| Copy of live (14,301 rows) | Complete, every record and total **identical** |
| Same, some phase files already run by hand | Complete, identical |
| Older test database (471,989 rows, 50,007 orders) | Complete, identical |
| Empty | Complete |
| Run twice | Nothing changes |
| Busy table | Undone completely, works on the next try |
| Undo | Back to the old tables, refused once new tables hold data |

**Totals before and after on the copy of live**: orders 1,030,369.27, payments 883,936.88, refunds 17,522.50, ledger 10,044,187.33 on both sides.

After the repair, Prisma's own comparison shows **no difference**.
