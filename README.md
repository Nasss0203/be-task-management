<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

Database operations: [Taskmanly V2 database baseline and migration runbook](docs/database-baseline.md).

### Migration workflow

Add or update the entity, register it once in `src/database/entities.ts`, then run:

```bash
npm run migration:generate
npm run migration:run
```

`migration:generate` compares TypeORM entity metadata with the current PostgreSQL
schema and writes a timestamped migration in `src/database/migrations`. It never
creates an empty migration. On a localhost database it first applies pending
migrations (for example teammates' migrations after a merge), so after a merge one
`npm run migration:generate` is enough. `migration:run` applies pending migrations in timestamp order, using a
transaction for each migration and TypeORM's `migrations` history table. Neither
command requires `migration:prepare` or `migration:preflight`.

Both commands verify baseline history and reviewed migration integrity. On a
localhost database, pre-baseline history only needs the same legacy migrations;
row ids and order may differ between developers' machines. Existing
schema checkpoints are checked when available. New states without a checkpoint
verify history and PostgreSQL version; use the optional `migration:audit` for deeper
checks. Review the generated `up()` and `down()` SQL before committing. `DROP TABLE`,
`DROP COLUMN`, dangerous type changes and similar data loss operations are blocked
unless `MIGRATION_ALLOW_DESTRUCTIVE=1` is explicitly set for generation. Executing an
already-recorded, unchanged migration on a localhost database needs no flag again.
Keep `synchronize: false` and never edit an already executed migration.

After cloning, run `npm install` once: it registers the git merge driver that merges
`migration-review-manifest.json` when two branches both generated migrations. Do
not run Prettier or ESLint `--fix` on generated migrations; their bytes are hashed.

#### Rebuild a local database from the baseline

If `migration:run` or `migration:generate` lists pre-baseline migrations that are
missing or extra, that local database was built from another migration history and
cannot be migrated safely. Keep it as a backup and switch to a fresh database
(PostgreSQL 18 server and `psql`; `task_manly_v2` itself is refused as a bootstrap
target). In Git Bash, with your own database user:

```bash
"C:/Program Files/PostgreSQL/18/bin/psql.exe" -U postgres -h localhost -c "CREATE DATABASE task_manly_v2_local OWNER your_db_user"
DB_NAME=task_manly_v2_local BASELINE_BOOTSTRAP_CONFIRM=EMPTY_DATABASE npm run baseline:bootstrap -- --expect-host=localhost --expect-port=5432 --expect-database=task_manly_v2_local --apply
```

Then set `DB_NAME=task_manly_v2_local` in `.env` and run `npm run migration:run`,
`npm run seed:billing`, `npm run seed:template-categories` and `npm run seed:super-admin`.

The PostgreSQL integration test uses a separate, empty database named by
`MIGRATION_TEST_DB_NAME` (ending in `_test`). It refuses the configured `DB_NAME` and
cleans up its test schema afterward. Example in PowerShell:

```powershell
$env:MIGRATION_TEST_DB_NAME = 'taskmanly_marketplace_test'
npm test -- --runInBand src/database/local-migration.spec.ts
```

#### Set up an empty server database

`docker-compose.prod.yml` runs Caddy, the app, PostgreSQL 18 and Redis. Only Caddy
publishes ports. It needs `.env` next to it, including `IMAGE_URI`, `TOOLS_IMAGE_URI`,
`API_DOMAIN`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `SHARE_LINK_SECRET` and the
`SUPER_ADMIN_*` values. PostgreSQL 18 uses the new `postgres18_data` volume. Never
mount or delete a PostgreSQL 16 volume to set it up.

Run this once, only for a new empty database. Replace `your_db_name` with the same
value as `DB_NAME`:

```bash
docker compose -f docker-compose.prod.yml run --rm -e BASELINE_BOOTSTRAP_CONFIRM=EMPTY_DATABASE tools npm run db:init -- --expect-host=postgres --expect-port=5432 --expect-database=your_db_name --apply
```

Without `--apply`, it only checks the target. `db:init` applies the baseline, checks
that there are no rows and no migration history, then runs the migrations and seeds.
Destructive SQL is allowed only for that first migration run. The command refuses a
database that is not empty. If it stops partway, check the database state first; it
never resets the database.

For later deploys, back up the database, review the new migrations, then run:

```bash
docker compose -f docker-compose.prod.yml run --rm tools npm run migration:run
```

This command blocks destructive SQL found in generated migrations. It does not scan
recorded handwritten migrations, so review those yourself. Do not run the seeds
again on each deploy.

`GET /api/v1/health` returns 200 when PostgreSQL and Redis respond, or 503 when either
one fails or does not respond within 2 seconds.

#### Staging deploy

`deploy/staging/` deploys one commit to the staging EC2 instance:

- On a push to `develop-v2` that passes CI, `push-images` pushes `back-task:<sha>`
  and `back-task:tools-<sha>` when the repository variable `STAGING_PUSH_ENABLED`
  is `true`. `deploy-staging` runs only when `STAGING_DEPLOY_ENABLED` is also `true`
  and the commit is still the latest on `develop-v2`.
- GitHub signs in to AWS through OIDC and runs the SSM document
  `TaskmanlyStagingDeploy`, which accepts only a full commit SHA.
- `staging.sh` takes a lock, reads settings from Parameter Store
  (`/taskmanly/staging/*`, names in `required-env.txt`), counts pending migrations
  without writing, backs up to S3, runs migrations once, starts the app and waits
  for its health check.
- Without migrations, an unhealthy release rolls back and the deploy still fails.
  After a migration it never rolls back or restores the database. A failed
  migration leaves the app stopped and blocks later deploys until someone checks
  the database and runs `staging.sh allow-retry`.
- `staging.sh restore-check` restores the latest backup from S3 into a temporary
  PostgreSQL 18 container and compares every table's row count and the schema.

Run the script tests with fake `docker` and `aws` commands on Linux:

```bash
bash deploy/staging/tests/run.sh
```

The AWS setup steps are in the project worklog (`worklog/tai-lieu/aws/`).

`migration:audit`, `migration:check`, `baseline:static`, and the older checkpoint
scripts remain available for CI and historical verification.

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
