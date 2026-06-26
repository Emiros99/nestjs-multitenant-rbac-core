# Contributing

Thanks for your interest in improving **nestjs-multitenant-rbac-core**. This
document describes the workflow and conventions we expect from contributions.

## Getting set up

1. Fork and clone the repository.
2. Install dependencies: `npm install`.
3. Start the backing services: `docker compose up -d`.
4. Copy the environment template: `cp .env.example .env` and adjust as needed.
5. Apply the schema and seed data:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
6. Run the app in watch mode: `npm run start:dev`.

## Ground rules

- **Language.** All code, comments, commit messages and documentation are
  written in English.
- **TypeScript strict mode** is non-negotiable — no `any` escape hatches and no
  disabled compiler checks.
- **Tenant isolation is a hard invariant.** Every data-access path must be
  scoped by `tenantId`, and the `tenantId` must originate from the route
  parameter / JWT, never from the request body. Do not weaken the guard chain.
- Keep changes focused; one logical change per pull request.

## Before you open a pull request

Run the full local gate and make sure everything is green:

```bash
npm run lint        # eslint --max-warnings 0 . (zero warnings tolerated)
npm run build       # type-check and compile
npm run test:e2e    # end-to-end test suite (requires Postgres + Redis)
```

Add or update tests for any behaviour you change. Security-relevant changes
(auth, guards, rate limiting, tenant isolation) must be covered by tests.

## Commit convention

We follow [Conventional Commits](https://www.conventionalcommits.org/). Each
commit message has the form:

```
<type>(<optional scope>): <short, imperative summary>
```

Common types:

| Type       | Use for                                                        |
| ---------- | -------------------------------------------------------------- |
| `feat`     | A new user-facing feature or endpoint.                         |
| `fix`      | A bug fix.                                                     |
| `docs`     | Documentation-only changes.                                    |
| `refactor` | A code change that neither fixes a bug nor adds a feature.     |
| `test`     | Adding or correcting tests.                                    |
| `chore`    | Build process, tooling, dependencies, or housekeeping.         |
| `perf`     | A change that improves performance.                            |
| `ci`       | Changes to CI configuration and scripts.                       |

Examples:

```
feat(users): add pagination to the tenant user listing
fix(auth): reject a revoked token whose jti is still within TTL
docs(readme): document the cross-tenant 403 behaviour
```

Breaking changes must be flagged with a `!` after the type/scope
(`feat(auth)!: ...`) and explained in the commit body.

## Pull request checklist

- [ ] The branch is up to date with the target branch.
- [ ] `npm run lint`, `npm run build` and `npm run test:e2e` all pass.
- [ ] New behaviour is covered by tests.
- [ ] Documentation (README, code comments) is updated where relevant.
- [ ] Commits follow the Conventional Commits format.

By contributing you agree that your contributions are licensed under the
project's [MIT License](./LICENSE).
