export interface PlatformFeature {
  slug: string;
  name: string;
  /** Shown in search results, below 60 letters. */
  title: string;
  heading: string;
  description: string;
  intro: string;
  /** How a shift uses it, in order. */
  steps: { title: string; text: string }[];
  capabilities: string[];
  faqs: { question: string; answer: string }[];
  related: string[];
}

/** Every sentence describes something the product does today. Add a claim only after the feature exists. */
export const PLATFORM_FEATURES: PlatformFeature[] = [
  {
    slug: "restaurant-pos",
    name: "Restaurant POS",
    title: "Restaurant POS Software for Dine-in and Takeaway",
    heading: "A restaurant POS for the counter, the floor and delivery",
    description: "Take dine-in, takeaway and delivery orders on one POS screen. Split bills, hold orders, print receipts and close the cash drawer without a spreadsheet.",
    intro: "The point of sale is where the queue forms, so it opens on the menu and stays there. The cashier picks dishes, sizes and extras, chooses the kind of order and takes the payment. The kitchen sees the order at once, stock goes down by the recipe, and the sale is already in the books.",
    steps: [
      { title: "Build the order", text: "Search or tap dishes, choose a size and extras, and add a note for the kitchen." },
      { title: "Hold it or send it", text: "Park an order while a guest decides, then bring it back without typing it again." },
      { title: "Take the payment", text: "Cash, card, Easypaisa, JazzCash or bank transfer, in one payment or split between guests." },
      { title: "Close the drawer", text: "Count the cash at the end of the shift and see the difference from what the system expected." },
    ],
    capabilities: ["Dine-in, takeaway and delivery in one screen", "Sizes, extras and combo deals", "Held orders and split bills", "Discount limits per restaurant", "Thermal and A4 receipts with your tax details", "Cash drawer shifts and a daily Z-report"],
    faqs: [
      { question: "Which payment methods can the cashier record?", answer: "Cash, card, Easypaisa, JazzCash and bank transfer. You choose in Settings which of them your restaurant accepts." },
      { question: "Can a guest pay only for what they ate?", answer: "Yes. A bill can be split by dish, shared equally or paid in parts until it is settled." },
      { question: "Do I need special hardware?", answer: "No. The POS runs in a browser on a computer, tablet or phone. A thermal printer is optional." },
    ],
    related: ["kitchen-display", "restaurant-accounting", "table-management"],
  },
  {
    slug: "qr-ordering",
    name: "QR Ordering",
    title: "QR Code Ordering System for Restaurants",
    heading: "QR code ordering that guests use without an app",
    description: "Guests scan the code on their table, read the menu in English, Urdu or Roman Urdu, order, call the waiter and split the bill. No app and no account needed.",
    intro: "Each table has its own code. A guest scans it with the phone camera and the menu opens for that table, with today's prices and only the dishes you can serve. Friends at the same table can build one order from their own phones.",
    steps: [
      { title: "Print the codes", text: "Create tables, then print one code for each. A code keeps working when you change the menu." },
      { title: "The guest orders", text: "They choose dishes, mark allergies and send the order from the table." },
      { title: "Your team confirms", text: "Staff approve the order, the kitchen cooks it and the guest follows its progress." },
    ],
    capabilities: ["English, Urdu and Roman Urdu menus, with Urdu read from right to left", "Group orders from several phones", "Allergy warnings and spice levels", "Waiter, water and bill requests", "Bill splitting and tips", "Private links that search engines are told not to list"],
    faqs: [
      { question: "Do guests have to install something?", answer: "No. The menu opens in the browser of any phone with a camera." },
      { question: "Can someone order from outside the restaurant?", answer: "You decide how table ordering is protected, for example by letting staff approve orders before they reach the kitchen." },
      { question: "What happens when a dish is sold out?", answer: "Mark it as unavailable once and it can no longer be ordered from any table, the counter or online." },
    ],
    related: ["table-management", "restaurant-pos", "online-ordering"],
  },
  {
    slug: "kitchen-display",
    name: "Kitchen Display",
    title: "Kitchen Display System (KDS) for Restaurants",
    heading: "A kitchen display that sends each dish to the right station",
    description: "Replace paper tickets with a kitchen screen. Orders reach the grill, bar or cold section with timers, notes and allergy alerts, and waiters see what is ready.",
    intro: "Paper tickets get lost, smudged and read too late. The kitchen display shows every order the moment it is approved, sorted by station and waiting time, and tells the floor when a dish is ready to be served.",
    steps: [
      { title: "Set up stations", text: "Name your own stations and give each dish its place." },
      { title: "Cook by the clock", text: "Timers show what has waited longest, with notes and allergies in plain sight." },
      { title: "Mark it ready", text: "The waiter, the counter and the guest see the change straight away." },
    ],
    capabilities: ["Your own stations, as many as you need", "Waiting times with warning levels you choose", "Kitchen notes and allergy alerts", "Dine-in, takeaway and delivery on one board", "Cooks see only the stations they work at", "Live updates without reloading the page"],
    faqs: [
      { question: "Can the bar have its own screen?", answer: "Yes. Each station can have its own screen, and a head chef can watch all of them together." },
      { question: "Which device does the kitchen need?", answer: "Any tablet, computer or screen with a modern browser and an internet connection." },
      { question: "Do scheduled delivery orders appear too early?", answer: "No. An order for later waits until it is time to start cooking it." },
    ],
    related: ["restaurant-pos", "inventory-management", "qr-ordering"],
  },
  {
    slug: "inventory-management",
    name: "Inventory Management",
    title: "Restaurant Inventory Management Software",
    heading: "Restaurant inventory that follows your recipes",
    description: "Track ingredients, batches, expiry dates, suppliers and waste. Every sale reduces stock by its recipe, so you see food cost and what to buy next.",
    intro: "Most restaurants know what they sold and guess what they used. When each dish has a recipe, every sale takes the right amount out of stock. What is missing at the count is then a real question and not a mystery.",
    steps: [
      { title: "Add ingredients", text: "Units, storage places, the lowest safe amount and the supplier." },
      { title: "Write recipes", text: "The cost of each dish follows from today's ingredient prices." },
      { title: "Receive goods", text: "Order from a supplier, receive in batches and keep the expiry dates." },
      { title: "Count and compare", text: "Count the shelf, approve the differences and see where stock is lost." },
    ],
    capabilities: ["Recipes and dish costing", "Low-stock and expiry warnings", "Purchase orders and supplier balances", "Stocktaking with approval", "Waste recorded with its cost and reason", "Reports you can export"],
    faqs: [
      { question: "Is stock reduced automatically?", answer: "Yes, for every dish that has a recipe. You can also decide whether a dish goes off the menu when its ingredients run out." },
      { question: "Can I track expiry dates?", answer: "Yes. Goods are kept in batches, and you are warned before a batch expires." },
      { question: "Who can see purchase prices?", answer: "Only people with the permission for costs. Others can count and move stock without seeing money." },
    ],
    related: ["restaurant-accounting", "kitchen-display", "business-intelligence"],
  },
  {
    slug: "restaurant-accounting",
    name: "Restaurant Accounting",
    title: "Restaurant Accounting and Expense Software",
    heading: "Restaurant accounting that writes itself from your sales",
    description: "See profit and loss, cash flow, expenses, supplier balances and budgets, taken from real orders, stock and payments instead of typed in again each evening.",
    intro: "Sales, refunds, stock, rider pay and supplier payments happen all day in different places. TableOS records each of them in one double-entry ledger, so the profit and loss statement is the sum of what really happened.",
    steps: [
      { title: "Sell as usual", text: "Paid orders, tax, discounts and refunds are booked on their own." },
      { title: "Add expenses", text: "Rent, electricity and repairs, with approval above the limit you set." },
      { title: "Read the result", text: "Profit and loss, balance sheet and cash flow for any period." },
      { title: "Lock the month", text: "Closed periods cannot be changed by accident." },
    ],
    capabilities: ["Profit and loss, balance sheet, trial balance and cash flow", "Expenses with approval and repeating bills", "Cash, bank and wallet accounts", "Money owed by customers and to suppliers", "Budgets compared with real spending", "Cash collected by riders kept apart from earnings"],
    faqs: [
      { question: "Is money collected by riders counted as income twice?", answer: "No. Cash on delivery stays recorded as owed by the rider until it is handed in, and the sale is counted once." },
      { question: "Can my accountant take the figures elsewhere?", answer: "Yes. Statements and transactions can be exported for other programs." },
      { question: "Does it replace a tax adviser?", answer: "No. It keeps your records and totals in order. Your adviser decides how they are declared." },
    ],
    related: ["inventory-management", "restaurant-pos", "business-intelligence"],
  },
  {
    slug: "table-management",
    name: "Table Management",
    title: "Restaurant Table Management and Floor Map",
    heading: "See every table, booking and waiter call on one map",
    description: "A live floor map shows which tables are free, eating, waiting to pay or being cleaned. Take online bookings, run a waitlist and answer calls in time.",
    intro: "On a busy evening the host needs one answer: where can these people sit? The floor map shows each room as it is, with the state of every table, its waiter, its bill and how long it has been waiting.",
    steps: [
      { title: "Draw your floor", text: "Add rooms such as Rooftop or Family Hall and place the tables." },
      { title: "Seat guests", text: "From an online booking, the waitlist or straight from the door." },
      { title: "Turn the table", text: "After payment the cleaning team is told, and the table becomes free again." },
    ],
    capabilities: ["A live map with your own rooms", "Online bookings with your own rules", "A waitlist for walk-in guests", "Waiters assigned to tables", "Waiter calls with waiting times", "A printable QR code for each table"],
    faqs: [
      { question: "Can guests book a table online?", answer: "Yes. Each restaurant has a booking page to share on Google Maps, Instagram or WhatsApp. You can switch it off at any time." },
      { question: "Can I have several rooms or floors?", answer: "Yes. Create as many areas as you need and arrange the tables in each." },
      { question: "What if a booking is larger than my tables?", answer: "You set the largest group that may book online, so a party you cannot seat is not accepted by accident." },
    ],
    related: ["qr-ordering", "restaurant-pos", "staff-management"],
  },
  {
    slug: "online-ordering",
    name: "Online Ordering",
    title: "Online Ordering System and Digital Menu",
    heading: "Your own online menu and ordering page",
    description: "Give your restaurant its own page with menu, prices, opening hours and online ordering. Share one link on WhatsApp, Instagram and Google Maps.",
    intro: "When people look for your restaurant they want the menu, the prices, the opening hours and a way to order. TableOS turns the menu you already manage into a public page with a page for each dish, and keeps it up to date when a price changes.",
    steps: [
      { title: "Fill in your profile", text: "Description, kind of food, address, hours and a picture." },
      { title: "Share the link", text: "The preview shows your name and picture on WhatsApp and Facebook." },
      { title: "Receive orders", text: "Orders arrive in the same place as those from the counter and the tables." },
    ],
    capabilities: ["A public profile with menu and prices", "A page for each dish, with its picture", "Orders for now or for later", "Titles and descriptions for search engines, written for you or by you", "One switch to hide the restaurant from search engines", "A link that keeps working when you rename the restaurant"],
    faqs: [
      { question: "Will my restaurant be first on Google?", answer: "No one can promise that. TableOS makes your pages easy to read for search engines. Your position depends on many things outside any software." },
      { question: "Can I keep my restaurant out of search results?", answer: "Yes. Switch listing off in Settings, under SEO and Search Visibility. Your links keep working for people who have them." },
      { question: "Do prices have to be changed twice?", answer: "No. The public page, the tables and the counter all read the same menu." },
    ],
    related: ["delivery-management", "qr-ordering", "customer-loyalty"],
  },
  {
    slug: "delivery-management",
    name: "Delivery Management",
    title: "Restaurant Delivery and Rider Management Software",
    heading: "Run your own deliveries, from the order to the rider's cash",
    description: "Set delivery areas and fees, assign riders, share live tracking and settle cash on delivery. Made for restaurants that deliver with their own riders.",
    intro: "Delivering with your own riders keeps the customer yours, but it needs order: who takes which bag, what the fee is, and whether the cash came back. TableOS keeps the whole trip on one board.",
    steps: [
      { title: "Draw your areas", text: "Set a fee, a smallest order and extra distance for each." },
      { title: "Send a rider", text: "Assign by hand or let the nearest free rider be offered the job." },
      { title: "Prove the handover", text: "The customer gives a code, and a photo can be added." },
      { title: "Settle the cash", text: "Each rider hands in what they collected, and the difference is shown." },
    ],
    capabilities: ["Areas with their own fees and hours", "Automatic or manual assignment", "A rider portal for the phone", "A private tracking page for each customer", "Delivery codes and proof", "Cash on delivery and rider earnings"],
    faqs: [
      { question: "How is the delivery fee worked out?", answer: "From the area of the address, the distance and your own rules, such as free delivery above a certain amount." },
      { question: "Do riders need an app from a store?", answer: "No. They open a private link in the browser of their phone." },
      { question: "Can anyone follow an order on the map?", answer: "No. The tracking page needs the private link of that order and is never listed in search engines." },
    ],
    related: ["online-ordering", "restaurant-accounting", "staff-management"],
  },
  {
    slug: "customer-loyalty",
    name: "Customer Loyalty",
    title: "Restaurant Loyalty Program and Coupons",
    heading: "Give regular guests a reason to come back",
    description: "Points, membership levels, stamp cards, coupons and birthday gifts in one loyalty program, checked at the counter, at the table and online.",
    intro: "A regular guest is worth more than a discount for strangers. Guests join with their phone number, collect points on what they pay, and use rewards wherever they order. You see what the program costs and what it brings back.",
    steps: [
      { title: "Set the rules", text: "Points for each amount spent, levels and what a point is worth." },
      { title: "Guests join", text: "At the table, online or at the counter, with a code sent to their phone." },
      { title: "Bring them back", text: "Send an offer to guests who agreed to receive messages." },
    ],
    capabilities: ["Points and membership levels", "Coupons with limits, dates and smallest order", "Stamp cards and happy hours", "Birthday rewards and invitations", "Campaigns that need approval before they are sent", "Permission to send messages recorded for each guest"],
    faqs: [
      { question: "Do guests earn points on tips or delivery fees?", answer: "Points follow the rules you set. By default they are counted on food and not on tips." },
      { question: "Can a coupon be used twice?", answer: "Only if you allow it. Limits for each guest and in total are checked when the order is placed." },
      { question: "Will guests receive messages they did not ask for?", answer: "No. Promotions go only to guests who agreed, and every message can be stopped with one link." },
    ],
    related: ["online-ordering", "business-intelligence", "restaurant-pos"],
  },
  {
    slug: "staff-management",
    name: "Staff Management",
    title: "Restaurant Staff, Attendance and Payroll Software",
    heading: "Roles, shifts and pay for the whole team",
    description: "Give each person their own sign-in and only the screens they need. Plan shifts, record attendance and leave, and work out pay from real hours.",
    intro: "One shared password means nobody knows who cancelled the order. In TableOS each person signs in with their own PIN or password, sees the screens of their role, and every important action carries a name.",
    steps: [
      { title: "Add your team", text: "Choose a role such as waiter, chef, cashier or rider, or create your own." },
      { title: "Plan the week", text: "Publish the duty schedule and answer leave requests." },
      { title: "Record the hours", text: "Staff clock in and out, with late arrivals and overtime noted." },
      { title: "Work out the pay", text: "Hours, overtime and rider earnings in one sheet, ready to check and export." },
    ],
    capabilities: ["Roles with single permissions you can change", "PIN sign-in on devices you allow", "Duty schedule, attendance and leave", "Payroll from recorded hours", "Tasks and announcements", "A history of who did what"],
    faqs: [
      { question: "Can a waiter see my revenue?", answer: "Only if you allow it. Revenue, costs and reports have their own permissions." },
      { question: "How do staff sign in?", answer: "On your restaurant's own staff page, with their employee ID and a PIN or password." },
      { question: "What happens when someone leaves?", answer: "Switch off their account. They are signed out, and their past work stays in the records." },
    ],
    related: ["table-management", "restaurant-accounting", "kitchen-display"],
  },
  {
    slug: "business-intelligence",
    name: "Business Intelligence",
    title: "Restaurant Analytics and Business Reports",
    heading: "Know what earns money before the month is over",
    description: "See sales, profit, peak hours and best dishes as they happen. Compare periods, set targets and try a price change before you print a new menu.",
    intro: "A full dining room can still lose money. The analytics bring sales, food cost, staff and expenses together and answer plain questions: which dishes earn, which hours are empty, and what must be sold today to cover the costs.",
    steps: [
      { title: "Look at today", text: "Sales, orders and the average bill, next to the same day last week." },
      { title: "Find the reason", text: "Open a figure to see the dishes, hours or costs behind it." },
      { title: "Try a change", text: "Work out what a new price or cost would do before you decide." },
    ],
    capabilities: ["Sales, profit and break-even", "Peak hours by weekday", "Dishes sorted by popularity and profit", "A forecast from your own past orders", "Targets and alerts for unusual days", "Scheduled reports and safe CSV exports"],
    faqs: [
      { question: "Where do the figures come from?", answer: "From your own orders, payments, stock and expenses. Nothing is estimated unless it is marked as a forecast." },
      { question: "Does the forecast use paid AI?", answer: "No. It is calculated from your own past orders for each weekday." },
      { question: "Can a manager see reports without the accounts?", answer: "Yes. Each kind of report follows the permissions of the person who opens it." },
    ],
    related: ["restaurant-accounting", "inventory-management", "customer-loyalty"],
  },
];

export const findFeature = (slug: string) => PLATFORM_FEATURES.find((feature) => feature.slug === slug);
