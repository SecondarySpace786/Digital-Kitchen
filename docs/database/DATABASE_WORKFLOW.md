# Database Workflow

The app and the database are released **separately**. Order: **database first, then the app**.

```
edit schema.prisma -> pnpm db:migrate (local) -> review SQL -> Neon backup branch
      -> pnpm db:deploy -> pnpm db:check says OK -> push the app
```

## 1. Commands

| Command | What it does | Changes data? |
| --- | --- | --- |
| `pnpm db:check` | Lists everything the database **lacks**. Exit code 1 when something is missing | No |
| `pnpm db:check --all` | The same, with full lists | No |
| `pnpm db:verify` | Checks links, ledger, payments and stock, and prints **totals** | No |
| `pnpm db:deploy` | Shows the target and the waiting updates | No |
| `pnpm db:deploy --confirm <target> --backup <branch>` | **Applies** the waiting updates | **Yes** |
| `pnpm db:push`, `db:migrate`, `db:seed` | **Local databases only**. They refuse any other address | Local only |

## 2. What db:check compares

1. Tables, columns, column types and enum values.
2. Indexes, unique rules, primary keys and foreign keys.
3. **Real-time triggers** and their function, which Prisma does not see.
4. Defaults and other details, through Prisma's own comparison.
5. Migrations that were never recorded.

## 3. Every future phase

1. Point `DATABASE_URL` at a **local** database.
2. Edit `prisma/schema.prisma`, then run `pnpm db:migrate --name what_changed`.
3. Read the SQL. Only **add**. Remove old columns in a later release, when no running version uses them.
4. New table that open screens must follow: add it to `prisma/realtime.sql`, and put the new version of that script in the migration too.
5. Write a `rollback.sql` beside the migration. It must refuse to remove tables that hold data.
6. Run `pnpm db:check` on the local database. It must say **OK**.
7. Put the commands of section 4 in the phase report.

## 4. Updating the live database

1. Make a **new backup branch** in Neon.
2. Save the current numbers: `pnpm db:verify --save before.json`. It fails while parts are missing, but still saves.
3. Look: `pnpm db:deploy`
4. Apply it with the command that step 3 prints.
5. Check: `pnpm db:check`
6. Compare: `pnpm db:verify --against before.json`, then delete `before.json`.

## 5. When something goes wrong

1. **The update stops:** it is undone completely. Try again at a quieter moment.
2. **Undo it:** run the `rollback.sql` of that migration. It refuses when the new tables already hold data.
3. **Data is wrong:** restore the Neon backup branch. Everything saved **after** the backup is lost, so this is the last resort.

## 6. Old scripts

`prisma/phase*.sql` and `prisma/navigation_favourites.sql` are **history**. Do not run them on a database that `pnpm db:deploy` manages. `prisma/realtime.sql` stays in use.
