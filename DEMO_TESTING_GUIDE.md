# Demo Testing Guide

## 1. Start

1. Sign in as the **owner** of your own restaurant.
2. Open **Settings**, then **Demo & Testing**.
3. Press **Create demo workspace**.
4. Choose a size and history, then **Generate complete data**.

| Size | Orders | Time measured on the local test database |
| --- | --- | --- |
| Small | 200 | 12 to 31 s |
| Medium | 1,500 | 62 to 117 s |
| Large | 10,000 | 230 s |

## 2. Test a role

1. Press a role button (**Owner, Manager, Waiter, Kitchen, Cashier, Receptionist, Rider, Cleaning**).
2. The amber **DEMO MODE** bar stays on every page.
3. Change role from the bar, or press **Return to my restaurant**.
4. For two roles at once, use a second browser or a private window. Sign in there as yourself and enter the demo.

## 3. Customer journey

1. As demo **Owner**, open **Tables & QR** and open a table's guest menu.
2. Order as a guest.
3. **Approve** it, move it to **preparing**, **ready** and **served**.
4. Record a payment on **Payments**. No money moves.
5. Mark the table **clean**.
6. Check **Inventory** and **Overview**.
7. Return to your restaurant and confirm nothing changed.

## 4. Simulation and scenarios

1. Pick **speed**, **event limit** and **stop after**, then press **Start**.
2. It advances only while the control panel or a demo page is **open**.
3. **Add 25 events now** adds records without waiting.
4. Each **scenario** states its expected result and links to the page.
5. **Table transfer** and **Multiple guests** need a free table. Run **Empty restaurant** first if the floor is full.

## 5. Clean up

1. **Reset to clean** keeps the profile and role sign-ins.
2. **Delete workspace** removes it. Return to your restaurant first.

## 6. What never leaves the server

1. Demo **email** and **WhatsApp** appear in the **Demo inbox** on the panel.
2. **Online checkout** is refused for demo orders.
3. A **demo backup** cannot be restored into a real restaurant.
