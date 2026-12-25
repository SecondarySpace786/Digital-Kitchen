This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Real-time updates

Screens update on their own as data changes. **Database triggers** announce each committed write, one **server-sent event stream** per browser tab carries the signal, and each screen re-fetches its own data.

```
write → Postgres trigger → pg_notify → /api/realtime (SSE) → screen re-fetches
```

1. **Install the triggers** once per database, and again after adding a table to `prisma/realtime.sql`: `pnpm db:realtime`
2. **Direct connection:** set `REALTIME_DATABASE_URL` only if `DATABASE_URL` goes through a pooler other than Neon's `-pooler` host.
3. **New screen:** add its tables to `lib/realtime/topics.ts` and call `useLiveData(TOPICS.yourScreen, reload)`.

4. **Remove the triggers:** `pnpm db:realtime:rollback`
5. **Region:** `vercel.json` runs the functions in Singapore (`sin1`), next to the database. Change it if the database moves.

Without the triggers, screens fall back to refreshing every 15 seconds and the status dot shows **Disconnected**.
