================================================================================
NETLIFY LIVE DEPLOYMENT & DATABASE SETUP GUIDE (SMART RESTAURANT OS)
================================================================================

Yeh guide step-by-step batati hai ke Netlify par:
1) "No active database restaurant workspace available..." error kaise khatam hoga
2) Data Backup & Restore (Export / Import) poori tarah kaise kaam karega
3) Live site par sab features (Orders, Menu, Tables, Loyalty, Backup) kaise chalenge

--------------------------------------------------------------------------------
PROBLEM KYA THI? (SHORT SUMMARY)
--------------------------------------------------------------------------------
- Aap ke local PC par PostgreSQL chal raha tha, is liye localhost:3000 par sab
  kaam kar raha tha.
- Netlify par aap ka local PC wala PostgreSQL access nahi ho sakta. Jab tak
  Netlify ko ek Cloud PostgreSQL database (DATABASE_URL) aur uske andar
  Restaurant record nahi milta, tab tak save/export/restore APIs 503 error deti
  hain: "No active database restaurant workspace available..."
- Code side par hum ne already fix kar diya hai ke:
  1. Settings page par Data Backup & Restore hamesha nazar aaye
  2. Cloud DB cold-start timeout 350ms se barha kar 2500ms kar diya gaya hai
  3. package.json mein "postinstall": "prisma generate" add kar diya gaya hai

================================================================================
STEP 1: APNA LATEST CODE GITHUB PAR PUSH KAREIN
================================================================================
Apne project folder (d:\My Work\Personal Work\cafe_table) mein PowerShell open
karein aur yeh commands chalayein:

  git add .
  git commit -m "fix: netlify backup panel visibility, db timeout, prisma postinstall"
  git push

================================================================================
STEP 2: FREE CLOUD POSTGRESQL DATABASE BANAYEIN (NEON YA SUPABASE)
================================================================================
Netlify khud PostgreSQL database provide nahi karta, is liye ek free cloud
PostgreSQL banana zaroori hai. Sabse asaan option: Neon (neon.tech)

Option A: Neon.tech (Recommended - Free & Fast)
1. https://neon.tech par jaayein aur GitHub/Google se free account banayein.
2. "Create a project" par click karein:
   - Project Name: cafe-table
   - Postgres Version: default (16/17)
   - Region: apne qareeb wala select karein (jaise Singapore ya Frankfurt)
3. Project banne ke baad Dashboard par "Connection string" / "Connect" nazar
   aayega.
4. Pooled ya Direct PostgreSQL connection string copy karein. Woh kuch aisi
   dikhegi:
   postgresql://neondb_owner:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require

Option B: Supabase (supabase.com)
1. https://supabase.com par project banayein.
2. Project Settings -> Database -> Connection string (URI) copy karein.
3. Password replace kar ke full URI save kar lein.

IMPORTANT:
- Connection string ke end mein "?sslmode=require" hona zaroori hai (Neon mein
  pehle se hota hai).

================================================================================
STEP 3: CLOUD DATABASE MEIN TABLES AUR INITIAL DATA DAALEIN
================================================================================
Nayi cloud database bilkul khali hoti hai. Us mein Prisma schema aur initial
restaurant/menu/tables daalne ke liye apne PC ke PowerShell mein yeh commands
chalayein (YOUR_CLOUD_DATABASE_URL ki jagah Step 2 wala URL lagayein):

  cd "d:\My Work\Personal Work\cafe_table"
  $env:DATABASE_URL="YOUR_CLOUD_DATABASE_URL"
  npx prisma db push
  pnpm db:seed

Agar yeh dono commands bina error ke complete ho jayein, to iska matlab hai aap
ki cloud database mein:
- Saari tables (Restaurant, Table, MenuItem, Order, Customer, etc.) ban chuki hain
- Default restaurant workspace + menu + tables seed ho chuke hain!

(Note: Yeh commands sirf EK baar chalani hain jab nayi cloud DB banayein.)

================================================================================
STEP 4: NETLIFY PAR ENVIRONMENT VARIABLES ADD KAREIN
================================================================================
1. https://app.netlify.com par login karein aur apni site open karein.
2. Jaayein: Site configuration -> Environment variables -> "Add a variable"
3. Yeh variables add karein:

   [1] DATABASE_URL   (ZAROORI)
       Value: Step 2 wala Cloud PostgreSQL URL paste karein.

   [2] AUTH_SECRET    (ZAROORI)
       Value: Koi bhi lamba random secret string (kam az kam 32 characters).
       Example banane ke liye PowerShell mein chalayein:
       node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
       Jo output aaye woh paste kar dein.

   [3] NEXTAUTH_SECRET (ZAROORI - same AUTH_SECRET wali value paste karein)
       Value: Wohi 32+ character wali random string.

   [4] AUTH_MODE      (OPTIONAL)
       Value: pin
       (Agar aap chahte hain ke login ke baghair Guest Mode/full access chalta
       rahe to "pin" rakhein ya khali chhor dein. Jab baad mein strict login
       lagana ho to isay "traditional" kar dein.)

   [5] DEV_AUTH_PIN   (OPTIONAL - sirf agar PIN login page use karna ho)
       Value: apni pasand ka PIN (jaise 1234)

4. Sab variables save kar lein (Scope: All scopes / Production + Deploy Previews).

================================================================================
STEP 5: NETLIFY PAR SITE REDEPLOY KAREIN
================================================================================
Environment variables add karne ke baad purane build ko update karna zaroori hai:

1. Netlify Dashboard mein jaayein: Deploys tab
2. "Trigger deploy" button par click karein -> "Clear cache and deploy site"
   select karein.
3. Build logs complete hone ka intezaar karein ("Site is live" aane tak).

================================================================================
STEP 6: LIVE SITE PAR VERIFICATION CHECKLIST
================================================================================
Deploy live hone ke baad apni Netlify URL par yeh cheezein test karein:

[ ] 1. Dashboard open ho raha hai aur restaurant ka data (tables/orders/menu)
       show ho raha hai (koi "Temporary PIN Mode" banner nahi aa raha).
[ ] 2. Settings (/dashboard/settings) open karein:
       - Upar Restaurant Settings save karne par error nahi aata.
       - Neeche "Data Backup & Restore" card nazar aa raha hai.
[ ] 3. Data Backup test karein:
       - "Load Summary" par click karein -> Tables, Menu Items, Orders ke counts
         show honge.
       - "Export JSON" par click karein -> restaurant backup .json file download
         hogi.
       - "Export CSV" par click karein -> orders .csv file download hogi.
[ ] 4. Guest QR Page (/r/<slug>/t/<token>) open karein:
       - Menu load hota hai, order place hota hai, Rewards tab aur Pay & Split
         Bill kaam karta hai.

================================================================================
TROUBLESHOOTING (AGAR KOI ISSUE AAYE TO)
================================================================================
1. Agar phir bhi "No active database restaurant workspace available" aaye:
   - Check karein ke Netlify par DATABASE_URL mein koi extra space ya quotes to
     nahi lag gaye.
   - Check karein ke Step 3 mein `npx prisma db push` aur `pnpm db:seed` usi
     exact DATABASE_URL par chalaya tha jo Netlify mein paste kiya hai.
   - Netlify Function logs check karein: Netlify -> Logs -> Functions.

2. Agar Data Backup Export par 401/403 error aaye:
   - Check karein ke AUTH_MODE="pin" hai (ya khali hai) aur AUTH_SECRET /
     NEXTAUTH_SECRET dono set hain.

3. Agar Prisma Client error aaye build mein:
   - "Clear cache and deploy site" se dobara deploy karein (package.json mein
     postinstall script ab automatically `prisma generate` run karti hai).
================================================================================
