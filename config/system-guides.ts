export interface GuideSection {
  titleEn: string;
  titleRo: string;
  summaryEn: string;
  summaryRo: string;
  pointsEn: string[];
  pointsRo: string[];
}

export interface GuideDefinition {
  titleEn: string;
  titleRo: string;
  subtitleEn: string;
  subtitleRo: string;
  sections: GuideSection[];
}

export const FULL_SYSTEM_GUIDE: GuideDefinition = {
  titleEn: "TableOS — Complete Platform Guide",
  titleRo: "TableOS — Mukammal Software Guide",
  subtitleEn:
    "Every module, workflow, and customer experience inside your Smart Restaurant OS.",
  subtitleRo:
    "Aap ke Smart Restaurant OS ka har module, workflow aur customer feature tafseel ke saath.",
  sections: [
    {
      titleEn: "A. Overview, Analytics & Daily Z-Report (/dashboard)",
      titleRo: "A. Overview, Analytics aur Daily Z-Report (/dashboard)",
      summaryEn:
        "Real-time command center showing live occupancy, active orders, today's revenue, 7-day sales charts, peak hours, top dishes, and printable Z-Report.",
      summaryRo:
        "Live command center jahan tables ki occupancy, active orders, aaj ki kamai, 7-day charts, peak hours, top dishes aur printable Z-Report milta hai.",
      pointsEn: [
        "Live KPI cards for Tables Occupied, Active Orders, Today's Revenue, and Open Alerts.",
        "One-click Daily Closing Z-Report print with payment method breakdown.",
        "Quick Refresh button and Setup Checklist.",
      ],
      pointsRo: [
        "Occupied Tables, Active Orders, Aaj ki Revenue aur Open Alerts ke live cards.",
        "1-click Daily Closing Z-Report print jis mein har payment method ka hisab hota hai.",
        "Quick Refresh button aur Setup Checklist.",
      ],
    },
    {
      titleEn: "B. Live Floor Map & Service Alerts (/dashboard/floor-map)",
      titleRo: "B. Live Floor Map aur Service Alerts (/dashboard/floor-map)",
      summaryEn:
        "Visual floor layout grouped by zone with real-time table statuses and instant guest assistance alerts.",
      summaryRo:
        "Zones ke hisab se tables ka live naksha aur customers ki Call Waiter / Water / Bill alerts.",
      pointsEn: [
        "Color-coded statuses: Available, Occupied, Reserved, Needs Cleaning.",
        "Instant audio chimes & 1-click Resolve or Clear All Alerts.",
        "5-second automatic live sync.",
      ],
      pointsRo: [
        "Color-coded status: Available, Occupied, Reserved, Needs Cleaning.",
        "Audio chime alerts aur 1-click Resolve ya Clear All Alerts.",
        "Har 5 second baad automatic live sync.",
      ],
    },
    {
      titleEn: "C. Live Orders, 1-Tap Approval & 80mm Thermal Print (/dashboard/orders)",
      titleRo: "C. Live Orders, 1-Tap Approval aur 80mm Print (/dashboard/orders)",
      summaryEn:
        "Approve incoming QR table and online delivery orders in one tap, print 80mm KOTs & Customer Bills, and track kitchen progress.",
      summaryRo:
        "QR table aur online delivery orders ko 1-tap mein approve karein, 80mm thermal KOT aur Customer Bill print karein.",
      pointsEn: [
        "1-Tap Approve sends orders straight to Kitchen Display (KDS).",
        "80mm Thermal Print KOT & Print Bill buttons with custom NTN/GST & footer.",
        "Automatic status sync with Delivery Orders.",
      ],
      pointsRo: [
        "1-Tap Approve se order seedha Kitchen Display (KDS) par chala jata hai.",
        "80mm Thermal Print KOT aur Print Bill buttons (NTN/GST aur custom footer ke saath).",
        "Delivery orders ka status khud-ba-khud sync rehta hai.",
      ],
    },
    {
      titleEn: "D. Kitchen Display System (KDS) & Stations (/dashboard/kitchen)",
      titleRo: "D. Kitchen Display System (KDS) aur Stations (/dashboard/kitchen)",
      summaryEn:
        "Dedicated station-based kitchen ticket board (Main, Grill, Bar) with Start Cooking, Mark Ready, and 80mm KOT printing.",
      summaryRo:
        "Alag kitchen stations (Main, Grill, Bar) ke liye live ticket board jahan Start Cooking, Mark Ready aur KOT print hota hai.",
      pointsEn: [
        "Filter tickets by All Active, Approved, Preparing, or Ready.",
        "Station color tags & item-level special notes.",
        "5-second auto-refresh for zero missed tickets.",
      ],
      pointsRo: [
        "All Active, Approved, Preparing aur Ready ke filters.",
        "Har station ka color tag aur dish ke special notes.",
        "Har 5 second baad auto-refresh taake koi order miss na ho.",
      ],
    },
    {
      titleEn: "E. Delivery Management, Riders & Online Ordering (/dashboard/delivery & /delivery/[slug])",
      titleRo: "E. Delivery Management, Riders aur Online Ordering (/dashboard/delivery & /delivery/[slug])",
      summaryEn:
        "One Delivery page with tabs for orders, live map, riders, zones, settlements, history and analytics, plus online ordering and live tracking for customers.",
      summaryRo:
        "Ek hi Delivery page par orders, live map, riders, zones, settlements, history aur analytics ke tabs, aur customers ke liye online ordering aur live tracking.",
      pointsEn: [
        "Public /delivery/[slug] storefront with categories, cart, variations, add-ons, and Cash on Delivery.",
        "Live customer tracking at /delivery/track/[orderId] with 8-step timeline & assigned rider details.",
        "Zones on a map or by area name decide the fee, the minimum order and the hours. The server always works out the fee.",
        "Riders sign in with their staff account and work at My Deliveries. Their location is shared only while they work and agree to it.",
        "Cash a rider collects stays on their account until a settlement is recorded. Their pay is counted apart from it.",
      ],
      pointsRo: [
        "Customers ke liye /delivery/[slug] page jahan menu, cart, add-ons aur Cash on Delivery available hai.",
        "/delivery/track/[orderId] par 8-step live tracking timeline aur rider ki details.",
        "Map par ya area ke naam se banaye gaye zones fee, minimum order aur hours tay karte hain. Fee hamesha server calculate karta hai.",
        "Riders apne staff account se sign in karke My Deliveries par kaam karte hain. Location sirf kaam ke dauran aur unki ijazat se share hoti hai.",
        "Rider ka jama kiya hua cash settlement tak uske account par rehta hai. Uski kamai alag ginti hai.",
      ],
    },
    {
      titleEn: "F. Tables, QR Codes & Printable Tent Cards (/dashboard/tables)",
      titleRo: "F. Tables, QR Codes aur Printable Tent Cards (/dashboard/tables)",
      summaryEn:
        "Create tables with seating capacities and zones, generate unique QR codes, download PNG/SVG, and print double-sided table tent cards.",
      summaryRo:
        "Tables aur seating capacity banayein, har table ka unique QR code, PNG/SVG download aur double-sided tent card print karein.",
      pointsEn: [
        "Open Link button to preview any table's live QR menu instantly.",
        "Regenerate QR token anytime if a table sticker is damaged.",
      ],
      pointsRo: [
        "Open Link button se kisi bhi table ka QR menu foran open karein.",
        "Sticker kharab hone par naya QR token regenerate kar sakte hain.",
      ],
    },
    {
      titleEn: "G. Menu, Variations, Add-Ons & Combos (/dashboard/menu)",
      titleRo: "G. Menu, Variations, Add-Ons aur Combos (/dashboard/menu)",
      summaryEn:
        "Full menu builder with categories, dish images, dietary tags, spice levels, size variants, modifiers, and bundle combo deals.",
      summaryRo:
        "Categories, dish photos, dietary tags, spice levels, size variants, add-ons aur combo deals manage karein.",
      pointsEn: [
        "Instant availability toggles (In Stock / Sold Out).",
        "Powers QR Table Menu, Online Delivery, and AI Menu Assistant.",
      ],
      pointsRo: [
        "1-click se dish ko Available ya Sold Out mark karein.",
        "Yahi menu QR Table, Online Delivery aur AI Menu Assistant mein use hota hai.",
      ],
    },
    {
      titleEn: "H. Payments, Split Bills & Local Wallets (/dashboard/payments)",
      titleRo: "H. Payments, Split Bills aur Local Wallets (/dashboard/payments)",
      summaryEn:
        "Accept Cash, Card, EasyPaisa, JazzCash, Bank Transfer, Apple Pay & Google Pay with bill splitting, tips, and digital receipts.",
      summaryRo:
        "Cash, Card, EasyPaisa, JazzCash, Bank Transfer, Apple Pay aur Google Pay accept karein, bill split aur digital receipt bhejein.",
      pointsEn: [
        "Show your Bank IBAN, EasyPaisa, and JazzCash account numbers directly to guests.",
        "Send digital receipts via Email & WhatsApp.",
      ],
      pointsRo: [
        "Apna Bank IBAN, EasyPaisa aur JazzCash number guest checkout par dikhayein.",
        "Email aur WhatsApp par foran digital receipt share karein.",
      ],
    },
    {
      titleEn: "I. Customers, Loyalty CRM & Guest Reviews (/dashboard/customers & /dashboard/reviews)",
      titleRo: "I. Customers, Loyalty CRM aur Guest Reviews (/dashboard/customers & /dashboard/reviews)",
      summaryEn:
        "Track repeat diners, loyalty points (50 pts = 15% reward), detailed multi-category reviews, and public /reviews/[slug] showcase.",
      summaryRo:
        "Repeat customers, loyalty points (50 pts = 15% discount), detailed reviews aur public /reviews/[slug] page manage karein.",
      pointsEn: [
        "Paginated reviews showcase with Food, Service, Ambience & Value breakdown.",
        "Toggle public reviews visibility & reviews per page in Settings.",
      ],
      pointsRo: [
        "Pagination aur filters ke saath Food, Service, Ambience aur Value ratings.",
        "Settings se public reviews ko On/Off aur per-page count control karein.",
      ],
    },
    {
      titleEn: "J. Table Bookings & Live Waitlist (/dashboard/bookings & /book/[slug])",
      titleRo: "J. Table Bookings aur Live Waitlist (/dashboard/bookings & /book/[slug])",
      summaryEn:
        "Public reservation & walk-in waitlist portal with international phone input, real-time table capacity filtering, and WhatsApp Table Ready alerts.",
      summaryRo:
        "Online table reservation aur live waitlist jis mein international phone selector, seating capacity filter aur WhatsApp alerts shamil hain.",
      pointsEn: [
        "Prevents overbooking by filtering tables matching guest count & reservation time.",
        "Staff can mark Confirm, Table Ready (sends WhatsApp), Seated, or Cancelled.",
      ],
      pointsRo: [
        "Guest count aur time ke mutabiq sirf suitable aur khali tables show hoti hain.",
        "Staff 1-click se Confirm, Table Ready (WhatsApp alert), Seated ya Cancel kar sakta hai.",
      ],
    },
    {
      titleEn: "K. Team Roles, 1-Tap Shift Clock-In/Out & Hours (/dashboard/staff)",
      titleRo: "K. Team Roles, 1-Tap Shift Clock-In/Out aur Hours (/dashboard/staff)",
      summaryEn:
        "Role-based staff accounts (Owner, Manager, Waiter, Kitchen, Cashier) with 1-tap header & Tools Clock In/Out and working hours log.",
      summaryRo:
        "Har role ke liye alag account aur Waiters/Kitchen staff ke liye 1-tap Clock In / Clock Out aur total working hours log.",
      pointsEn: [
        "Live elapsed shift timer in the header and full team attendance table.",
      ],
      pointsRo: [
        "Header mein live shift timer aur Staff page par poori team ka attendance log.",
      ],
    },
    {
      titleEn: "L. Dual AI Assistants, 6 Themes, Timings & Settings (/dashboard/settings)",
      titleRo: "L. Dual AI Assistants, 6 Themes, Timings aur Settings (/dashboard/settings)",
      summaryEn:
        "Workspace customization with 6 dynamic color themes + Dark Mode, restaurant operating hours, WhatsApp preferences, receipt settings, AI toggles, and JSON/CSV backup.",
      summaryRo:
        "6 color themes + Dark Mode, restaurant timings, WhatsApp alerts, 80mm receipt settings, AI toggles aur JSON/CSV backup.",
      pointsEn: [
        "Staff AI searches live sales, team roles, tables/QR, Order # (e.g. ORD-...), and customer name/phone/email.",
        "Guest AI recommends dishes in English & Roman Urdu inside the QR table menu.",
      ],
      pointsRo: [
        "Staff AI se sales, team roles, tables/QR, Order # aur customer details search karein.",
        "Guest AI customers ko English aur Roman Urdu mein dishes suggest karta hai.",
      ],
    },
  ],
};

export const PUBLIC_BOOKING_GUIDE: GuideDefinition = {
  titleEn: "How Table Booking & Live Waitlist Works",
  titleRo: "Table Booking aur Live Waitlist Kaise Kaam Karta Hai",
  subtitleEn: "Reserve a table in advance or join the live walk-in queue in seconds.",
  subtitleRo: "Pehle se table reserve karein ya walk-in waitlist mein apna number lagayein.",
  sections: [
    {
      titleEn: "1. Choose Reservation or Live Waitlist",
      titleRo: "1. Reservation ya Live Waitlist Select Karein",
      summaryEn:
        "Switch between 'Reserve a Table' for upcoming dates/times and 'Join Live Waitlist' if you are arriving soon.",
      summaryRo:
        "Aane wale din/waqt ke liye 'Reserve a Table' aur foran aane ke liye 'Join Live Waitlist' select karein.",
      pointsEn: [
        "Enter your full name and WhatsApp number (Pakistan +92 default, all countries supported).",
        "Select your guest count — available tables automatically filter to match your party size.",
      ],
      pointsRo: [
        "Apna naam aur WhatsApp number likhein (Pakistan +92 default hai, har country selectable hai).",
        "Guests ki tadad select karein — tables khud-ba-khud aap ke group size ke mutabiq filter ho jati hain.",
      ],
    },
    {
      titleEn: "2. Pick Table, Date & Special Requests",
      titleRo: "2. Table, Time aur Special Request Likhein",
      summaryEn:
        "Choose an available table, pick your date & time, and add optional notes like Window Seat or Birthday.",
      summaryRo:
        "Khali table aur date/time select karein, aur agar koi special request ho (Window Seat, Birthday) to add karein.",
      pointsEn: [
        "Check your live booking status anytime using your phone number at the bottom.",
        "Click the restaurant's address for Google Maps or phone number to call directly.",
      ],
      pointsRo: [
        "Neeche apna phone number daal kar kisi bhi waqt apni booking ka live status check karein.",
        "Restaurant ke address par click kar ke Google Maps ya phone par direct call kar sakte hain.",
      ],
    },
  ],
};

export const PUBLIC_DELIVERY_GUIDE: GuideDefinition = {
  titleEn: "How Online Food Delivery Works",
  titleRo: "Online Food Delivery Kaise Order Karein",
  subtitleEn: "Browse the live menu, customize your meal, and track delivery to your door.",
  subtitleRo: "Live menu dekhein, apni pasand ki dishes add karein aur ghar baithe order track karein.",
  sections: [
    {
      titleEn: "1. Browse & Customize Your Order",
      titleRo: "1. Menu Dekhein aur Order Customize Karein",
      summaryEn:
        "Search dishes or filter by category, choose size variations, add-ons, and special kitchen instructions.",
      summaryRo:
        "Categories ya search se dishes dhoondein, size variations, add-ons aur kitchen notes add karein.",
      pointsEn: [
        "Your Cart Bar at the bottom shows live item count and total.",
        "Subtotal, tax, and area/free delivery fee update automatically.",
      ],
      pointsRo: [
        "Neeche Cart Bar par aap ko items aur total bill live nazar aata hai.",
        "Subtotal, tax aur area-wise ya free delivery fee khud calculate hoti hai.",
      ],
    },
    {
      titleEn: "2. Checkout & Live Order Tracking",
      titleRo: "2. Checkout aur Live Order Tracking",
      summaryEn:
        "Enter your contact & delivery address, choose Cash on Delivery, and get an instant Tracking Number (DEL-... / ORD-...).",
      summaryRo:
        "Apna naam, phone aur mukammal address likhein, Cash on Delivery select karein aur foran Tracking Number hasil karein.",
      pointsEn: [
        "Use the 'Track Your Order' bar at the top anytime with your DEL- or ORD- number.",
        "Watch live progress from Order Placed to Rider Assigned and Delivered.",
      ],
      pointsRo: [
        "Top par 'Track Your Order' box mein apna DEL- ya ORD- number daal kar live status dekhein.",
        "Order Placed se Rider Assigned aur Delivered tak har step live update hota hai.",
      ],
    },
  ],
};

export const PUBLIC_DELIVERY_TRACK_GUIDE: GuideDefinition = {
  titleEn: "How Live Delivery Tracking Works",
  titleRo: "Live Delivery Tracking Kaise Kaam Karti Hai",
  subtitleEn: "Real-time 8-step order progress synced directly with the restaurant & rider.",
  subtitleRo: "Restaurant kitchen aur rider se juda hua live 8-step order status.",
  sections: [
    {
      titleEn: "Real-Time Kitchen & Rider Updates",
      titleRo: "Kitchen aur Rider ke Live Updates",
      summaryEn:
        "This page updates by itself, so you always see the latest step without reloading.",
      summaryRo:
        "Yeh page khud update hota hai taake aap ko bina reload kiye naya status milta rahe.",
      pointsEn: [
        "8 steps: Order Placed → Confirmed → Preparing → Ready for Pickup → Rider Assigned → Picked Up → On the Way → Delivered.",
        "Once a rider is assigned, their name and vehicle appear here. The map shows them only while your order is their next stop.",
      ],
      pointsRo: [
        "8 steps: Order Placed → Confirmed → Preparing → Ready for Pickup → Rider Assigned → Picked Up → On the Way → Delivered.",
        "Rider assign hote hi unka naam aur vehicle yahan show hota hai. Map par rider tab dikhta hai jab aap ka order unka agla stop ho.",
      ],
    },
  ],
};

export const PUBLIC_REVIEWS_GUIDE: GuideDefinition = {
  titleEn: "About Verified Guest Reviews",
  titleRo: "Verified Guest Reviews ke Baare Mein",
  subtitleEn: "Honest dining feedback submitted directly by seated restaurant guests.",
  subtitleRo: "Restaurant mein khana khane wale customers ke asli aur verified reviews.",
  sections: [
    {
      titleEn: "Detailed Ratings & Filtering",
      titleRo: "Detailed Ratings aur Filters",
      summaryEn:
        "Every review includes overall stars plus Food, Service, Ambience, and Value scores, highlight tags, and recommendation status.",
      summaryRo:
        "Har review mein overall stars ke saath Food, Service, Ambience aur Value ratings, tags aur recommendation status shamil hota hai.",
      pointsEn: [
        "Filter by star rating (5★, 4★, 3★, 1–2★), search by keyword, or sort by Newest / Highest.",
        "Live auto-refresh keeps new diner feedback up to date every 5 seconds.",
      ],
      pointsRo: [
        "Star rating (5★, 4★, 3★, 1–2★), search bar aur Newest/Highest sort se reviews filter karein.",
        "Har 5 second mein naye reviews khud update hote rehte hain.",
      ],
    },
  ],
};

export const GUEST_TABLE_APP_GUIDE: GuideDefinition = {
  titleEn: "How Smart Table QR Ordering Works",
  titleRo: "Smart Table QR Ordering Kaise Kaam Karti Hai",
  subtitleEn: "Everything you can do right from your table — order, pay, play & earn rewards.",
  subtitleRo: "Apni table par baithe order karein, bill pay karein, games khelein aur rewards jeetein.",
  sections: [
    {
      titleEn: "1. Menu, AI Assistant & Live Order ETA",
      titleRo: "1. Menu, AI Assistant aur Live Order ETA",
      summaryEn:
        "Browse dishes & combos, customize variants/add-ons, ask the AI Menu Assistant in English or Roman Urdu, and track live kitchen ETA.",
      summaryRo:
        "Dishes aur combos dekhein, AI Menu Assistant se English ya Roman Urdu mein poochein aur live kitchen timer dekhein.",
      pointsEn: [
        "Tap 'Call Waiter' or Assistance buttons anytime for water, cutlery, or bill.",
        "Tap Wi-Fi in the header to view the restaurant's guest Wi-Fi password.",
      ],
      pointsRo: [
        "Paani, cutlery ya waiter bulane ke liye 'Call Waiter' ya Assistance buttons use karein.",
        "Header mein Wi-Fi button se guest Wi-Fi password dekh sakte hain.",
      ],
    },
    {
      titleEn: "2. Split Bills, Table Games & Loyalty Rewards",
      titleRo: "2. Split Bills, Table Games aur Loyalty Rewards",
      summaryEn:
        "Pay full or split bills (1/2, 1/3, 1/4, Custom), play Tic-Tac-Toe / Trivia / Word Duel, and earn points toward 15% off.",
      summaryRo:
        "Poora ya split bill pay karein, khane ke intezar mein Table Games khelein aur 50 points par 15% discount jeetein.",
      pointsEn: [
        "Leave detailed feedback to earn +5 bonus loyalty points when you include your email.",
      ],
      pointsRo: [
        "Feedback submit karne par (email ke saath) aap ko +5 bonus loyalty points milte hain.",
      ],
    },
  ],
};
