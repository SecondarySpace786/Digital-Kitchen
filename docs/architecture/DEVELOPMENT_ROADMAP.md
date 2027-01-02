# TableOS Development Roadmap

Each phase starts only after the owner **approves** the one before it.

**Statuses:** Not Started, In Progress, Implemented, Testing, Verified, Blocked.
**Verified** means it was actually exercised on a test database.

| Phase | Module | Status |
| --- | --- | --- |
| 01 | System audit, stability, security and smart dining sessions | **In Progress** (awaiting review) |
| 02 | Smart inventory and supplier management | **Testing** (awaiting review) |
| 02.5 | Demo workspace, data generator and live simulation | **Testing** (awaiting review) |
| 03 | Finance, expenses and profit management | **Testing** (awaiting review) |
| 04 | Advanced POS and counter billing | In Review: core done, see [PHASE_04_AUDIT_REPORT.md](../audit-reports/PHASE_04_AUDIT_REPORT.md) |
| 05 | Advanced staff and workforce management | Implemented, see [PHASE_05_PROGRESS.md](../development-phases/PHASE_05_PROGRESS.md) |
| 06 | Premium customer experience | Implemented, see [PHASE_06_AUDIT_REPORT.md](../audit-reports/PHASE_06_AUDIT_REPORT.md) |
| 07 | Loyalty, membership and marketing | Implemented, see [PHASE_07_AUDIT_REPORT.md](../audit-reports/PHASE_07_AUDIT_REPORT.md) |
| 08 | Advanced delivery management | Implemented, see [PHASE_08_AUDIT_REPORT.md](../audit-reports/PHASE_08_AUDIT_REPORT.md) |
| 09 | Business intelligence and analytics | Implemented, see [PHASE_09_AUDIT_REPORT.md](../audit-reports/PHASE_09_AUDIT_REPORT.md) |
| 09.5 | Production readiness | Implemented, see [PHASE_09_5_PRODUCTION_READINESS.md](../audit-reports/PHASE_09_5_PRODUCTION_READINESS.md) |
| 09.7 | SEO and Google search visibility | Implemented and tested locally, see [PHASE_09_7_IMPLEMENTATION.md](../development-phases/PHASE_09_7_IMPLEMENTATION.md) |
| 10 | Advanced AI business assistant | Implemented and tested locally, see [PHASE_10_AUDIT_REPORT.md](../audit-reports/PHASE_10_AUDIT_REPORT.md) |
| 11 | PWA and offline support | Implemented and tested locally, see [PHASE_11_AUDIT_REPORT.md](../audit-reports/PHASE_11_AUDIT_REPORT.md) |
| 12 | Multi-branch management | Implemented, audited and repaired locally, ready for a pilot, see [PHASE_12_AUDIT_REPORT.md](../audit-reports/PHASE_12_AUDIT_REPORT.md) |
| 13 | Digital menu customization and branding | Not Started |
| 14 | SaaS and platform super admin system | Not Started |

Details: [PHASE_01_PROGRESS.md](../development-phases/PHASE_01_PROGRESS.md), [PHASE_02_PROGRESS.md](../development-phases/PHASE_02_PROGRESS.md), [DEMO_SYSTEM_PROGRESS.md](../development-phases/DEMO_SYSTEM_PROGRESS.md), [PHASE_03_PROGRESS.md](../development-phases/PHASE_03_PROGRESS.md).

## Before starting a new session

1. Read `AGENTS.md`, this file and the current phase's progress file.
2. Check `git status` and keep uncommitted work.
3. Never test against the live database in `.env`.

**Open before production use of Phases 06 to 10:** the live database lacks the tables these phases need. See [PHASE_09_5_PRODUCTION_READINESS.md](../audit-reports/PHASE_09_5_PRODUCTION_READINESS.md).

**Next task:** owner review of the phases above, then close their open items.
