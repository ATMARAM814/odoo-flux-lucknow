# Known Issues & Scope Notes

1. **Shared Foundation Conflict**: This repository initially contained only documentation on `main`. A minimal swappable shell (`server/app/core/`, `server/app/main.py`, `web/src/shared/`) was added on `feat/operations-v2` so all modules run and test standalone. When Shantanu's shared shell lands on `main`, mount `operations_router` and `OperationsRouter` inside his shell and remove the temporary shell files.
2. **Database Engine**: Local dev and pytest use SQLite (with WAL + mutex lock) for zero-setup verification. Production/integration uses PostgreSQL via `DATABASE_URL` and Alembic; adding PostgreSQL `btree_gist` exclusion constraints on `ops_lessons` is recommended for multi-worker deployments.
3. **Peer APIs**: Default `MOCK_PEERS=true` logs outgoing alerts and billing charge syncs in memory (`GET /api/v1/operations/alerts-log`).
4. **Demo Login**: The shell includes a role switcher for rapid testing of `admin`, `staff`, `instructor`, `learner`, `parent`, and `mechanic` without password entry.
