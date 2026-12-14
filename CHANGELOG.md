# Changelog

## [0.5.1](https://github.com/maulairfani/envel/compare/v0.5.0...v0.5.1) (2026-12-14)


### Bug Fixes

* **codemode:** allow sandbox network access to the database host ([#73](https://github.com/maulairfani/envel/issues/73)) ([ed07a3c](https://github.com/maulairfani/envel/commit/ed07a3cac49c8acaf342548a511a5fe8b125492e))

## [0.5.0](https://github.com/maulairfani/envel/compare/v0.4.1...v0.5.0) (2026-12-14)


### Features

* **accounts:** add YNAB-style RTA-direct balance adjustment ([#44](https://github.com/maulairfani/envel/issues/44)) ([#45](https://github.com/maulairfani/envel/issues/45)) ([27c0d3a](https://github.com/maulairfani/envel/commit/27c0d3a13a80fd5ec813387cf8932dea0932e621))
* add @envel/contracts package and configure API CORS/trustedOrigins ([d2edea0](https://github.com/maulairfani/envel/commit/d2edea0a05d45242a2492196e9e947dfc15f0b5c))
* add accounts, wishlist pages, auth flow, and connect frontend to backend API ([8a09779](https://github.com/maulairfani/envel/commit/8a09779b716526fc1ac0c27e4d6ab258d1f82d8b))
* add envel budgeting skill + rename envelope target_types to spend/save scheme ([eb07d67](https://github.com/maulairfani/envel/commit/eb07d6793401a879fc4af06c020a831784d05d38))
* add server icon (💰 emoji as SVG data URI) ([cab3908](https://github.com/maulairfani/envel/commit/cab3908aa17f68c46234a4da3ecc770c528c65d7))
* add TEST_TOKEN mode, seed script, and evaluation harness ([7112728](https://github.com/maulairfani/envel/commit/711272897155964b7a54bd67912ea3c9c5972051))
* add transactions and envelopes pages with static mock data ([eac456f](https://github.com/maulairfani/envel/commit/eac456fe3c9d27374115b0745e1599bda37e6101))
* add user memory tool and rename tool namespace to envel ([7dec5bd](https://github.com/maulairfani/envel/commit/7dec5bdabaddebfbcb81f1761e2d233218eee013))
* add wishlist table and CRUD tools ([274327e](https://github.com/maulairfani/envel/commit/274327e3a2b542e1a1ec40100f1df3a242e7efbf))
* **agent:** add LangGraph Deep Agent (MCP tools, custom auth + token passthrough, skills middleware, per-user memory, tool error handling, dockerized) ([81f3fc3](https://github.com/maulairfani/envel/commit/81f3fc3d3852d40b7539c6f6b6a219f5e6f8e7ed))
* **analytics:** period-based bar chart with solo/additive legend filter ([44ae9bc](https://github.com/maulairfani/envel/commit/44ae9bcccab0c7dd7d82f0d5415a34ec3ea45b40))
* **api:** implement @envel/api with Hono, Better Auth MCP OAuth 2.1, REST v1, and MCP server ([4e19cf1](https://github.com/maulairfani/envel/commit/4e19cf1c205171937deb03a66ac8495c162b75ed))
* apply Envel design system and add marketing site ([49d6b09](https://github.com/maulairfani/envel/commit/49d6b09a69f82945ff4c36f05d61f0c9c6eeceed))
* **auth:** add minimal OAuth auth server + JWT wiring on MCP ([aba3a48](https://github.com/maulairfani/envel/commit/aba3a482e50389bf31257575043154d48fd752c7))
* **auth:** migrate to better-auth 1.7 with MCP OAuth provider ([#68](https://github.com/maulairfani/envel/issues/68)) ([b1f958f](https://github.com/maulairfani/envel/commit/b1f958f1e2be693861bf91af34c62e88482d2bf6))
* **auth:** signup flow, Google OAuth for platform, schema migration ([2608da2](https://github.com/maulairfani/envel/commit/2608da2ec88e469d536bde422c0fef36288e48db))
* **auth:** split mcp internal vs public auth URL; fix deploy.sh (auth migrate + healthcheck retry) ([98ce951](https://github.com/maulairfani/envel/commit/98ce9519286ff3eae3647928091e127f5b00d3c4))
* **briefing:** user-customizable morning briefing via MCP hint ([ef8f574](https://github.com/maulairfani/envel/commit/ef8f5741beef4f5bd1edf87f4a0de19bf28f5646))
* **budget:** add custom budget cycle start day ([#31](https://github.com/maulairfani/envel/issues/31)) ([34c8654](https://github.com/maulairfani/envel/commit/34c865497eb3f04b95d390b318e34397793a1f62))
* connect wishlist page to backend API ([5ef9d10](https://github.com/maulairfani/envel/commit/5ef9d10e9b10443801d2a73832af34401563c3f8))
* **core:** implement @envel/core 3-axis ZBB budget engine and analytics ([86bda53](https://github.com/maulairfani/envel/commit/86bda53f8de923b544283a02b28cf4a6a0dc2dce))
* dashboard page with attention alerts, dark mode, and nominal toggle ([2dbe532](https://github.com/maulairfani/envel/commit/2dbe53219cd84ac0a444e575757a0512537f13de))
* **db:** scaffold pnpm monorepo, PostgreSQL 19 compose, and @envel/db with RLS ([648ace6](https://github.com/maulairfani/envel/commit/648ace6376d6a542372e459323a4896b959fdd1e))
* **deploy:** dockerized stack, GHCR CI/CD, per-app .env + pydantic DB URLs ([658b81d](https://github.com/maulairfani/envel/commit/658b81d5ec94c81057cb793c66e67874772275c3))
* **envelopes:** drag-and-drop reorder with cross-group moves ([863e384](https://github.com/maulairfani/envel/commit/863e384b7d8f9ffee8aaf5c28ef49e5a281c9a59))
* **envelopes:** hide archived by default with toggle to show them ([9a7a5a9](https://github.com/maulairfani/envel/commit/9a7a5a9fc1841b80b049bd1d8f004466cc5c45d7))
* **goals:** add wishlist goals with idempotent envelope conversion ([#34](https://github.com/maulairfani/envel/issues/34)) ([#37](https://github.com/maulairfani/envel/issues/37)) ([d6de321](https://github.com/maulairfani/envel/commit/d6de321925485f56715a53e1725b80eb0c98f3bf))
* Google OAuth login for MCP + Google Drive auto-backup ([deaf78b](https://github.com/maulairfani/envel/commit/deaf78b9e1b65a7e999855f7de4ef196a5f9a002))
* kickstart apps/platform — FastAPI dashboard with session auth ([f65fc7e](https://github.com/maulairfani/envel/commit/f65fc7e11b267f91d2447ccb1b57c9702018f450))
* **mcp:** add code mode search and execute ([#35](https://github.com/maulairfani/envel/issues/35)) ([#38](https://github.com/maulairfani/envel/issues/38)) ([a0f17fc](https://github.com/maulairfani/envel/commit/a0f17fc421774a325fe92f1854e533fbd4cf862b))
* **mcp:** add envelopes_view snapshot app and set/add assign mode in plan_action ([cc13e87](https://github.com/maulairfani/envel/commit/cc13e878045063ea649244c3c944d2de1c1d46a1))
* **mcp:** add generative-ui visualize tool + envelope icons, redesign envelopes view and tidy transactions table ([e7924d8](https://github.com/maulairfani/envel/commit/e7924d8932d6dc9ca2b4600c64b8ee1ca6b473d2))
* **mcp:** add interactive transactions_view app and surface balances + ready-to-assign in get_workspace ([9693a16](https://github.com/maulairfani/envel/commit/9693a1646cc99a0249e51ff17fcec312c87cfc01))
* **mcp:** expose tag tools so Claude can tag and query via chat ([85274fa](https://github.com/maulairfani/envel/commit/85274fa3954c39cc6b891e653ece8c0be68a6b80))
* **mcp:** replace query tool with 7 domain tools (get_workspace, account/envelope/group crud, write/read transactions, plan_action) ([6ee7355](https://github.com/maulairfani/envel/commit/6ee7355f601326207f81381a696ab395ccb99cab))
* migrate entire codebase to English + add PRD and sprint plan ([9c79f53](https://github.com/maulairfani/envel/commit/9c79f535baf598c44684ecb86346051565016a17))
* migrate to envel.dev and serve platform at subdomain root ([686e960](https://github.com/maulairfani/envel/commit/686e960ea8b01376dd2d37897b1e40f160245252))
* **onboarding:** add backend setup-progress tracking and sync wizard completion state ([37cc8ab](https://github.com/maulairfani/envel/commit/37cc8abc2863040c0be997b5fdaa7e212153dd1e))
* platform web rebuild with analytics dashboard ([ae82f1e](https://github.com/maulairfani/envel/commit/ae82f1ecd7f15562e1b7f1436bc11595ba83489e))
* **platform:** morning briefing settings card ([5ab63d2](https://github.com/maulairfani/envel/commit/5ab63d2bb414e94901e8d58a4633fd30f1a31b46))
* replace users.json with SQLite + bcrypt auth, add structured logging ([aeefd2d](https://github.com/maulairfani/envel/commit/aeefd2ddbfce2c5d97c9a41738139b91bf4e8a5e))
* **scheduled-payments:** add idempotent plan layer for recurring bills ([#36](https://github.com/maulairfani/envel/issues/36)) ([8464c05](https://github.com/maulairfani/envel/commit/8464c05e821af0c364d8040934e7ac47ae56277d)), closes [#33](https://github.com/maulairfani/envel/issues/33)
* **settings:** tabbed account settings + sidebar polish ([2866802](https://github.com/maulairfani/envel/commit/286680278d5b3a152a3270a8a003fa5003478a36))
* sign up flow end-to-end with provisioning + introspection + Alembic ([31959b6](https://github.com/maulairfani/envel/commit/31959b6fe1b59ad6d2770a9d14228bda64dfc639))
* Sprint 4 - React frontend scaffold + platform backend REST API refactor ([067d12f](https://github.com/maulairfani/envel/commit/067d12f66b4cc9908e1fe55c2c92b5cd2dcf9409))
* Sprint 4 polish + Sprint 5 Dashboard page ([4bedeac](https://github.com/maulairfani/envel/commit/4bedeac4cc594fdd3b8b14a20e18422382dbb7fd))
* Sprint 6 - Budget page + scheduled transactions ([9a0a0e7](https://github.com/maulairfani/envel/commit/9a0a0e784b264bde32f2ee9eac2a54c586e5b8ac))
* Sprint 7 - Transactions page with filters + add transaction form ([a276a16](https://github.com/maulairfani/envel/commit/a276a16f40b2410014d94ae60c1b241bb6640903))
* Sprint 8 - Chat page with LangGraph reasoning agent + OpenRouter ([dcb5e0f](https://github.com/maulairfani/envel/commit/dcb5e0f293d4712ca18c53525fa8b2fc9e61884c))
* SQLite encryption at rest + session security hardening (Sprint 3) ([0a87a4a](https://github.com/maulairfani/envel/commit/0a87a4a08d7e62f9de8316f2c0c80d98bd5b8909))
* **tags:** per-transaction tags with filter, editor, and analytics ([c741976](https://github.com/maulairfani/envel/commit/c7419760dc6531cbef5f111641ad3f066637d306))
* **web:** /api/lg reverse-proxy to LangGraph agent (cookie→bearer, streaming) ([e4d90bd](https://github.com/maulairfani/envel/commit/e4d90bdcb75330886ddcdbb71ecadf4f9d81be12))
* **web:** chat UI — langgraph-sdk useStream via /api/lg, thread sidebar, tool-call + markdown rendering ([fa9406b](https://github.com/maulairfani/envel/commit/fa9406bacdeb529a0ecc8ab5cb6bafa165a98af1))
* **web:** data pages (envelopes/transactions/accounts) via MCP read-path + period picker, multi-select tx filters, memo display & aggregates ([a476b71](https://github.com/maulairfani/envel/commit/a476b710701839aef6f8a50f3f503f92d9995b96))
* **web:** dockerize + CI/CD for chat.envel.dev (standalone image, compose, deploy health-check) ([d9a5018](https://github.com/maulairfani/envel/commit/d9a5018c69d2a13c4529cd683e9aace90f919d9e))
* **web:** implement Envel web dashboard foundation and core views ([05cf972](https://github.com/maulairfani/envel/commit/05cf9725729335f385cb75cb18d10cbaf12db5fa))
* **web:** implement M3 transactions ledger and 3-axis transaction modal ([79567f0](https://github.com/maulairfani/envel/commit/79567f0c4ac7dc9d6c6fb3bcc8a2719d99c6544a))
* **web:** implement M4 accounts modal and settings page ([2ad273e](https://github.com/maulairfani/envel/commit/2ad273e324471101d63fa6d8419c4e44907980a2))
* **web:** implement Milestone 2 Budget & Envelopes feature ([3ef0fed](https://github.com/maulairfani/envel/commit/3ef0fed3aa73dceb7e9cfda4a14dcf2f5b846ee1))
* **web:** native login (server-side OAuth code exchange) + route guard ([007eb54](https://github.com/maulairfani/envel/commit/007eb5415e0df8ea93a4280a9a17a45f476bd232))
* **web:** responsive mobile layout ([#9](https://github.com/maulairfani/envel/issues/9)) ([37e31c9](https://github.com/maulairfani/envel/commit/37e31c9c5eb5220a387cb025aac4661b474a6b9f))
* **web:** scaffold apps/web, design system, auth & app shell (Milestone 1) ([0c44301](https://github.com/maulairfani/envel/commit/0c4430103e49bde30d0c4dda51139ee4659f67d8))
* **web:** scaffold Next.js app + Envel design system (tokens, General Sans, shadcn-style primitives, chat patterns, /styleguide) ([081aedd](https://github.com/maulairfani/envel/commit/081aeddbd0150a23ed6d69dd5159317af6fcaf46))
* **web:** wire Budget, Transactions, Accounts & Settings into router and AppShell ([d1b658e](https://github.com/maulairfani/envel/commit/d1b658e618eee9fe76a60885fb57b7d1a2d8b090))
* **wishlist:** default sort by priority ([5da6992](https://github.com/maulairfani/envel/commit/5da69920d6d50381f8ee34180200f607c79c0676))
* **wishlist:** require icon on new items and render it everywhere ([106ee7c](https://github.com/maulairfani/envel/commit/106ee7c2c9685edbe64e7de305aa4c0ea046c6a3))


### Bug Fixes

* add ResourcesAsTools and PromptsAsTools transforms for Claude.ai compat ([84f34b0](https://github.com/maulairfani/envel/commit/84f34b025b786a0fa2a6c0785b62d512c56aa7f6))
* **agent/web:** account balance adjustment via plan_action + RTA reporting, single AI avatar per turn ([f486a29](https://github.com/maulairfani/envel/commit/f486a29e5179c3866d4c8f46d7232ac825583bdb))
* **api,db:** align Better Auth 1.3 config, .env loading, and add pnpm-lock.yaml ([7c82af6](https://github.com/maulairfani/envel/commit/7c82af6d59edd89ad13ffd881f57008c584e4652))
* **auth:** publish on host 9001 (9000 dipakai Portainer di VM) ([9e89e5b](https://github.com/maulairfani/envel/commit/9e89e5b4946f8c9538a02b2229c51fddd4dc35f6))
* **auth:** use public AS_BASE_URL for Google OAuth redirect; drop inline user indexes ([d4deaea](https://github.com/maulairfani/envel/commit/d4deaea7fe633b1663291e17bddbee9bf08ece9e))
* **ci:** update deploy paths for new server layout ([d8ed6fb](https://github.com/maulairfani/envel/commit/d8ed6fb879736962ce76144a9db852e1352d2c46))
* **docker:** include packages/contracts in API Dockerfile ([1836fb0](https://github.com/maulairfani/envel/commit/1836fb085c0108f95a795ab65a2d51d8ae8efb80))
* **envelopes:** show badge for all 4 target types on envelope row ([0c3d67a](https://github.com/maulairfani/envel/commit/0c3d67a8299a3d8cf3d10d3832c03c5b76eb3ccc))
* **envelopes:** tidy mobile row — target as caption, mask Rp 0, consistent dots ([cbd7837](https://github.com/maulairfani/envel/commit/cbd7837c4c01ba626cdf8f77bdbad4ccf15e80b2))
* **marketing:** mobile responsive layout and nav ([b00b278](https://github.com/maulairfani/envel/commit/b00b278784acddea52cf3a7f5a09120db3afe0b4))
* **mcp:** defer stream close until body flushes & harden .gitignore ([#20](https://github.com/maulairfani/envel/issues/20)) ([c244695](https://github.com/maulairfani/envel/commit/c244695c798311afb69efce0afb4ac327e4fb5aa))
* **mcp:** use RemoteAuthProvider and stateless_http for Claude.ai compatibility ([b647b09](https://github.com/maulairfani/envel/commit/b647b098c67b86961744c2286a30235a28715a99))
* persist OAuth clients and tokens to SQLite, extend TTL to 30 days ([a1a0a5d](https://github.com/maulairfani/envel/commit/a1a0a5dd2abada74fed44e4730a50f2b57222176))
* persist showNominal state across pages ([d1a594c](https://github.com/maulairfani/envel/commit/d1a594cf198d447c119488e9c13b3a7b7a90763c))
* remove finance namespace from apps_mcp mount ([48c1bd3](https://github.com/maulairfani/envel/commit/48c1bd39801e0ad933ed4c0cf5e8986044260b40))
* remove NeedsAttention component, add row borders to transactions ([655b247](https://github.com/maulairfani/envel/commit/655b2479a7fc02d09bf1c854ee83b50d00f3e32a))
* remove unused HardDrive import in app-sidebar ([d2179c8](https://github.com/maulairfani/envel/commit/d2179c82fc1d1aced8c943e5dc16944e531d36c6))
* responsive transaction rows — compact layout on mobile ([7da5ac5](https://github.com/maulairfani/envel/commit/7da5ac583b6dabfb44207835631c25a7d27e229e))
* safe envelope deletion with archive support and transaction guards ([cbeb933](https://github.com/maulairfani/envel/commit/cbeb933a36369c28b6c6f5264637b0a6e9ec9024))
* **schema:** remove default envelope/group seed data that caused deleted envelopes to reappear ([52ba153](https://github.com/maulairfani/envel/commit/52ba153bca229ce09b43d0cb56b0e42087eaef23))
* transaction row layout — envelope icons, separate columns, net daily total ([c43f827](https://github.com/maulairfani/envel/commit/c43f827542582d3ec0fea8bccddabfbc77c9e2cb))
* **transactions:** show destination account name on transfer rows ([6aa3c01](https://github.com/maulairfani/envel/commit/6aa3c01abd3ec5cc31e16ecda061bbd9fed03da2))
* **transactions:** theme-aware envelope/account pills ([af0d936](https://github.com/maulairfani/envel/commit/af0d936642d8f26bca23ec45a99358c612bc2d34))
* **transactions:** use real envelope icon and populate filters from full lists ([c0a9b46](https://github.com/maulairfani/envel/commit/c0a9b46365dc4196c54c95cfa7071e37e29d11ed))
* **ui:** make AmountsVisibleBadge icon-only on mobile ([74fba71](https://github.com/maulairfani/envel/commit/74fba71c904ed12428b847b1deb8c7e6f91ec1da))
* update TemplateResponse calls for Starlette 1.0 compatibility ([9c7a293](https://github.com/maulairfani/envel/commit/9c7a293df1a3e93dedc54c34ae0ecc57599b5410))
* **web:** prevent PeriodPicker from pushing AmountsVisibleBadge off-screen on mobile ([d731388](https://github.com/maulairfani/envel/commit/d731388cb4cb4f7879d2044f7202dddcc643d10b))
* **web:** proxy redirect 500 behind proxy (+ OSS setup & docs) ([#6](https://github.com/maulairfani/envel/issues/6)) ([730939b](https://github.com/maulairfani/envel/commit/730939b60492ca4ad9d85bcde0c2796fc007c25a))
* **web:** relative auth redirects so login/logout/guard work behind the proxy (no more 0.0.0.0:3000) ([cd8b4d4](https://github.com/maulairfani/envel/commit/cd8b4d460a957acea77a58eb71366f01303e4af9))
* **web:** use absolute baseURL for Better Auth client ([19d588b](https://github.com/maulairfani/envel/commit/19d588b7dc32ae967235a37db816eb7e9244db32))
* **web:** use real PNG logo lockup in header ([3e78896](https://github.com/maulairfani/envel/commit/3e788963f91b187252640d084f6d3fd019db8d4c))


### Code Refactoring

* **auth, mcp:** restructure into layered apps with Postgres + Alembic + sign up flow ([8b8b0d6](https://github.com/maulairfani/envel/commit/8b8b0d671848a619f46aeabb69751f1428ec262f))
* convert read-only tools to resources, add prompts, remove quick_add ([383f44e](https://github.com/maulairfani/envel/commit/383f44e83c3eba2bf5f1841beb1ab158b95e86aa))
* migrate from Turso/libsql to local SQLite ([1374cf9](https://github.com/maulairfani/envel/commit/1374cf970c8acce4477e51f4c8cf665c5da4fdd4))
* modularize dashboard, fix design system consistency ([1a18002](https://github.com/maulairfani/envel/commit/1a18002700dc897ec3be5c0b31572b31c7691981))
* move prompts to dedicated prompts/ folder ([e60705c](https://github.com/maulairfani/envel/commit/e60705ca0be68d1f5cc5d185d65710b472c7fdcf))
* multi-user support with per-user Turso DB and API key auth ([35eac4c](https://github.com/maulairfani/envel/commit/35eac4c24bdc8575ffd5741d50506205a5f2c348))
* per-module FastMCP instances, compose in server via _mount() ([7e8f8f7](https://github.com/maulairfani/envel/commit/7e8f8f7f3bed835fa0ff8fa7c2beec0165c85408))
* rename project from Rejeki to Envel ([5bcf587](https://github.com/maulairfani/envel/commit/5bcf58745be93209d69fb1746e99d63a3d1bd229))
* reorder sidebar, rename dashboard to analytics, add accounts placeholder ([ce360f5](https://github.com/maulairfani/envel/commit/ce360f502aab0dd554516b21b3193940a56fbc67))
* restrukturisasi menjadi monorepo ([896213c](https://github.com/maulairfani/envel/commit/896213cdd4a520f1d488c193c6f9133a55a0c78e))
* revert resources back to tools, keep onboarding-status as resource ([7585fea](https://github.com/maulairfani/envel/commit/7585feaa05010d38f3e45ddde5d7534deb97b0b1))


### Documentation

* add contributor and agent guide (AGENTS.md) ([f26fb11](https://github.com/maulairfani/envel/commit/f26fb1175d9a836343683090ba1b9df308285621))
* add Envel v2 architecture and PostgreSQL 19 database specification ([784c4cb](https://github.com/maulairfani/envel/commit/784c4cb1e91e8a707c5d9de6167b896a26468967))
* add VPS deployment guide to README ([8c48ade](https://github.com/maulairfani/envel/commit/8c48adef8a287ffacd4d564821cf7c48c92025b7))
* translate README to English ([cc21bdb](https://github.com/maulairfani/envel/commit/cc21bdba78fabb34f8b27e73460ca7a843f9144f))
* update README and add step-by-step deploy guide ([4c8eab4](https://github.com/maulairfani/envel/commit/4c8eab438269f1738f8945d5ec34c06f6973e4f9))
* update README untuk struktur monorepo baru ([efbb8ab](https://github.com/maulairfani/envel/commit/efbb8abcf0cf212f376f63e3da57b66045b5d967))


### Chores

* add devops/fastapi/docker/PM skills and track .claude config ([55c98ae](https://github.com/maulairfani/envel/commit/55c98ae6b69a3210bd5c8596680050204a7b4b1f))
* add OSS governance files, rewrite README/CLAUDE for AI-first positioning, and make all docs/code/UI English-only ([8afc75a](https://github.com/maulairfani/envel/commit/8afc75abaecb83f1a1a5c9291253eb049bddd98c))
* **ci:** exclude generated CHANGELOG from Biome ([#49](https://github.com/maulairfani/envel/issues/49)) ([30c13a3](https://github.com/maulairfani/envel/commit/30c13a39e86c8a01207983e3f878e53d0cf13d19))
* **ci:** pin better-auth updates until 1.7 migration ([#64](https://github.com/maulairfani/envel/issues/64)) ([064bca4](https://github.com/maulairfani/envel/commit/064bca4de6b2adc3ea149037f313918c472ed4db))
* default MCP mode to code in deployment ([#40](https://github.com/maulairfani/envel/issues/40)) ([5ca387b](https://github.com/maulairfani/envel/commit/5ca387b276c04bbc74fc94c4760d8a121aee14d2))
* **deps:** bump hono from 4.13.23 to 5.0.1 ([#54](https://github.com/maulairfani/envel/issues/54)) ([dee9eb6](https://github.com/maulairfani/envel/commit/dee9eb61ede4af50904bfa613e8c1919adec715c))
* **deps:** bump minor and patch dependencies ([#52](https://github.com/maulairfani/envel/issues/52)) ([a41bc7b](https://github.com/maulairfani/envel/commit/a41bc7b227b8c48c30dbdf24153db2daddaf6690))
* **deps:** bump node from 22-alpine to 26-alpine in /apps/api in the docker-dependencies group across 1 directory ([#41](https://github.com/maulairfani/envel/issues/41)) ([0179cb4](https://github.com/maulairfani/envel/commit/0179cb4d83760a646953b9e09f8186889205455e))
* **deps:** bump the github-actions group across 1 directory with 8 updates ([#48](https://github.com/maulairfani/envel/issues/48)) ([136e527](https://github.com/maulairfani/envel/commit/136e52760563914c4eedeef7da323917dd30fee0))
* **deps:** bump the npm-minor-patch group across 1 directory with 9 updates ([#70](https://github.com/maulairfani/envel/issues/70)) ([e11304f](https://github.com/maulairfani/envel/commit/e11304f62fd744ca1fab85f363eb627459ca2200))
* **deps:** upgrade Node types, Drizzle, postgres, and Hono node-server ([#58](https://github.com/maulairfani/envel/issues/58)) ([ac1d8c1](https://github.com/maulairfani/envel/commit/ac1d8c14444dafb36cd3bf3d3860ba0772205688))
* **deps:** upgrade Vite 8, plugin-react 6, and lucide-react 1 ([#59](https://github.com/maulairfani/envel/issues/59)) ([4da6d29](https://github.com/maulairfani/envel/commit/4da6d29051d8094395a777a79c742dcbe3f950ea))
* **deps:** upgrade zod to 4 ([#61](https://github.com/maulairfani/envel/issues/61)) ([5cb35e7](https://github.com/maulairfani/envel/commit/5cb35e733f671517de60cbb5cccebdf7a8b7c3fa))
* **docker,dx:** containerize API with one-shot migrate service and add Makefile ([a1bc995](https://github.com/maulairfani/envel/commit/a1bc99584ae0ea1b4037553322a8864d21d9f624))
* drop Next boilerplate (README, favicon, default svgs) + unused brand source art; add apps/agent/.gitignore ([152d4d8](https://github.com/maulairfani/envel/commit/152d4d89c26cd53c9c590beefc6e185c8d9c02dc))
* drop tracked .agents skills + skills-lock; skills now local in .claude/skills ([69696bf](https://github.com/maulairfani/envel/commit/69696bfc3bf61a9320a80a7458524a59e606c921))
* ignore HANDOFF.md in .gitignore ([dc2b335](https://github.com/maulairfani/envel/commit/dc2b335bbf39ef31fb956f1ed3ed7b14dcdb0ee9))
* **main:** release 0.2.0 ([#47](https://github.com/maulairfani/envel/issues/47)) ([8f6d872](https://github.com/maulairfani/envel/commit/8f6d87220294f3c509ec0e795458037ae82e4113))
* **main:** release 0.3.0 ([#50](https://github.com/maulairfani/envel/issues/50)) ([5a89e9c](https://github.com/maulairfani/envel/commit/5a89e9ca1d3e162c346d9f60360401c7650fbb9e))
* **main:** release 0.3.1 ([#51](https://github.com/maulairfani/envel/issues/51)) ([3fd68c2](https://github.com/maulairfani/envel/commit/3fd68c2abd380b7042c095cee5e39aa41336ff8a))
* **main:** release 0.3.2 ([#62](https://github.com/maulairfani/envel/issues/62)) ([1a3fab2](https://github.com/maulairfani/envel/commit/1a3fab29ee625dcddc977db35a6dfa99cbb224d5))
* **main:** release 0.3.3 ([#65](https://github.com/maulairfani/envel/issues/65)) ([0f11313](https://github.com/maulairfani/envel/commit/0f11313737a589818c85eb45a0346b9b5fa20f71))
* **main:** release 0.4.0 ([#69](https://github.com/maulairfani/envel/issues/69)) ([fa0cffa](https://github.com/maulairfani/envel/commit/fa0cffaa67a6a533ad4ee1a1ccbc976aa7c9205a))
* **main:** release 0.4.1 ([#71](https://github.com/maulairfani/envel/issues/71)) ([a49fdfc](https://github.com/maulairfani/envel/commit/a49fdfcda22409c0b3963b633bcbf28790a2d87f))
* merge remote main, keeping platform reset (resolve delete/modify conflicts) ([1cf5f83](https://github.com/maulairfani/envel/commit/1cf5f838502ddd7d4f3e865c260fbea46f6eb379))
* move deploy guide to DEPLOY.md (gitignored) ([e83698c](https://github.com/maulairfani/envel/commit/e83698ca2c1882b53b1181bea7b2583fb6c338a7))
* professionalize OSS setup and refresh README/docs ([e88b2c0](https://github.com/maulairfani/envel/commit/e88b2c049427298d7cc5b9ed481d184c45211c92))
* **release:** wire release-please, app version, and docker tags ([#46](https://github.com/maulairfani/envel/issues/46)) ([48909aa](https://github.com/maulairfani/envel/commit/48909aae80070336cc4539128ff03bd7f8a51896))
* remove evaluation and seed test files ([a5c776c](https://github.com/maulairfani/envel/commit/a5c776c1ccf080c4e591c2591a4727e8cf2fa299))
* remove legacy auth/mcp/platform/marketing apps and drop -new suffix ([aca1876](https://github.com/maulairfani/envel/commit/aca18767d1515dc20395d33ad49e0bc995ff81e5))
* remove unused platform_db.py ([94e66c5](https://github.com/maulairfani/envel/commit/94e66c5c3a9a5d971ecc59925acbe2d58624db26))
* reset all project files for clean rebuild ([#12](https://github.com/maulairfani/envel/issues/12)) ([e360e50](https://github.com/maulairfani/envel/commit/e360e509458ed5d011cad11c62bc45ebfa7b6c34))
* reset platform web to boilerplate for fresh rebuild ([36cc56d](https://github.com/maulairfani/envel/commit/36cc56de9d1b73cfc9868806b408dc8c25ddf102))
* sync requirements.txt to fastmcp, gitignore users.json ([66445eb](https://github.com/maulairfani/envel/commit/66445eb5a4168550b15a1ec4a0f7869031a8aac9))


### Operations & CI/CD

* **backup:** simple automated daily local DB backup ([#32](https://github.com/maulairfani/envel/issues/32)) ([fc857d0](https://github.com/maulairfani/envel/commit/fc857d0aedfa7151a8fb5e7421656bc2168da32d))
* **docker:** optimize envel API/migrate image size and compose build reuse ([#27](https://github.com/maulairfani/envel/issues/27)) ([f700f99](https://github.com/maulairfani/envel/commit/f700f9907c06730d84b5a6e84bdae240ffc758b5))
* release automation, backup runbook & ZBB invariant CLI ([#21](https://github.com/maulairfani/envel/issues/21)) ([0c4abda](https://github.com/maulairfani/envel/commit/0c4abda3c38f4bb3a59c36f4797fa07b5431bdc6))

## [0.4.1](https://github.com/maulairfani/envel/compare/v0.4.0...v0.4.1) (2026-12-14)


### Chores

* **deps:** bump the npm-minor-patch group across 1 directory with 9 updates ([#70](https://github.com/maulairfani/envel/issues/70)) ([e11304f](https://github.com/maulairfani/envel/commit/e11304f62fd744ca1fab85f363eb627459ca2200))

## [0.4.0](https://github.com/maulairfani/envel/compare/v0.3.3...v0.4.0) (2026-12-14)


### Features

* **auth:** migrate to better-auth 1.7 with MCP OAuth provider ([#68](https://github.com/maulairfani/envel/issues/68)) ([b1f958f](https://github.com/maulairfani/envel/commit/b1f958f1e2be693861bf91af34c62e88482d2bf6))

## [0.3.3](https://github.com/maulairfani/envel/compare/v0.3.2...v0.3.3) (2026-12-14)


### Chores

* **ci:** pin better-auth updates until 1.7 migration ([#64](https://github.com/maulairfani/envel/issues/64)) ([064bca4](https://github.com/maulairfani/envel/commit/064bca4de6b2adc3ea149037f313918c472ed4db))

## [0.3.2](https://github.com/maulairfani/envel/compare/v0.3.1...v0.3.2) (2026-12-14)


### Chores

* **deps:** bump hono from 4.13.23 to 5.0.1 ([#54](https://github.com/maulairfani/envel/issues/54)) ([dee9eb6](https://github.com/maulairfani/envel/commit/dee9eb61ede4af50904bfa613e8c1919adec715c))

## [0.3.1](https://github.com/maulairfani/envel/compare/v0.3.0...v0.3.1) (2026-12-14)


### Chores

* **deps:** bump minor and patch dependencies ([#52](https://github.com/maulairfani/envel/issues/52)) ([a41bc7b](https://github.com/maulairfani/envel/commit/a41bc7b227b8c48c30dbdf24153db2daddaf6690))
* **deps:** bump node from 22-alpine to 26-alpine in /apps/api in the docker-dependencies group across 1 directory ([#41](https://github.com/maulairfani/envel/issues/41)) ([0179cb4](https://github.com/maulairfani/envel/commit/0179cb4d83760a646953b9e09f8186889205455e))
* **deps:** bump the github-actions group across 1 directory with 8 updates ([#48](https://github.com/maulairfani/envel/issues/48)) ([136e527](https://github.com/maulairfani/envel/commit/136e52760563914c4eedeef7da323917dd30fee0))
* **deps:** upgrade Node types, Drizzle, postgres, and Hono node-server ([#58](https://github.com/maulairfani/envel/issues/58)) ([ac1d8c1](https://github.com/maulairfani/envel/commit/ac1d8c14444dafb36cd3bf3d3860ba0772205688))
* **deps:** upgrade Vite 8, plugin-react 6, and lucide-react 1 ([#59](https://github.com/maulairfani/envel/issues/59)) ([4da6d29](https://github.com/maulairfani/envel/commit/4da6d29051d8094395a777a79c742dcbe3f950ea))
* **deps:** upgrade zod to 4 ([#61](https://github.com/maulairfani/envel/issues/61)) ([5cb35e7](https://github.com/maulairfani/envel/commit/5cb35e733f671517de60cbb5cccebdf7a8b7c3fa))

## [0.3.0](https://github.com/maulairfani/envel/compare/v0.2.0...v0.3.0) (2026-12-14)


### Features

* **accounts:** add YNAB-style RTA-direct balance adjustment ([#44](https://github.com/maulairfani/envel/issues/44)) ([#45](https://github.com/maulairfani/envel/issues/45)) ([27c0d3a](https://github.com/maulairfani/envel/commit/27c0d3a13a80fd5ec813387cf8932dea0932e621))

## [0.2.0](https://github.com/maulairfani/envel/compare/v0.1.0...v0.2.0) (2026-12-14)


### Features

* add @envel/contracts package and configure API CORS/trustedOrigins ([d2edea0](https://github.com/maulairfani/envel/commit/d2edea0a05d45242a2492196e9e947dfc15f0b5c))
* add accounts, wishlist pages, auth flow, and connect frontend to backend API ([8a09779](https://github.com/maulairfani/envel/commit/8a09779b716526fc1ac0c27e4d6ab258d1f82d8b))
* add envel budgeting skill + rename envelope target_types to spend/save scheme ([eb07d67](https://github.com/maulairfani/envel/commit/eb07d6793401a879fc4af06c020a831784d05d38))
* add server icon (💰 emoji as SVG data URI) ([cab3908](https://github.com/maulairfani/envel/commit/cab3908aa17f68c46234a4da3ecc770c528c65d7))
* add TEST_TOKEN mode, seed script, and evaluation harness ([7112728](https://github.com/maulairfani/envel/commit/711272897155964b7a54bd67912ea3c9c5972051))
* add transactions and envelopes pages with static mock data ([eac456f](https://github.com/maulairfani/envel/commit/eac456fe3c9d27374115b0745e1599bda37e6101))
* add user memory tool and rename tool namespace to envel ([7dec5bd](https://github.com/maulairfani/envel/commit/7dec5bdabaddebfbcb81f1761e2d233218eee013))
* add wishlist table and CRUD tools ([274327e](https://github.com/maulairfani/envel/commit/274327e3a2b542e1a1ec40100f1df3a242e7efbf))
* **agent:** add LangGraph Deep Agent (MCP tools, custom auth + token passthrough, skills middleware, per-user memory, tool error handling, dockerized) ([81f3fc3](https://github.com/maulairfani/envel/commit/81f3fc3d3852d40b7539c6f6b6a219f5e6f8e7ed))
* **analytics:** period-based bar chart with solo/additive legend filter ([44ae9bc](https://github.com/maulairfani/envel/commit/44ae9bcccab0c7dd7d82f0d5415a34ec3ea45b40))
* **api:** implement @envel/api with Hono, Better Auth MCP OAuth 2.1, REST v1, and MCP server ([4e19cf1](https://github.com/maulairfani/envel/commit/4e19cf1c205171937deb03a66ac8495c162b75ed))
* apply Envel design system and add marketing site ([49d6b09](https://github.com/maulairfani/envel/commit/49d6b09a69f82945ff4c36f05d61f0c9c6eeceed))
* **auth:** add minimal OAuth auth server + JWT wiring on MCP ([aba3a48](https://github.com/maulairfani/envel/commit/aba3a482e50389bf31257575043154d48fd752c7))
* **auth:** signup flow, Google OAuth for platform, schema migration ([2608da2](https://github.com/maulairfani/envel/commit/2608da2ec88e469d536bde422c0fef36288e48db))
* **auth:** split mcp internal vs public auth URL; fix deploy.sh (auth migrate + healthcheck retry) ([98ce951](https://github.com/maulairfani/envel/commit/98ce9519286ff3eae3647928091e127f5b00d3c4))
* **briefing:** user-customizable morning briefing via MCP hint ([ef8f574](https://github.com/maulairfani/envel/commit/ef8f5741beef4f5bd1edf87f4a0de19bf28f5646))
* **budget:** add custom budget cycle start day ([#31](https://github.com/maulairfani/envel/issues/31)) ([34c8654](https://github.com/maulairfani/envel/commit/34c865497eb3f04b95d390b318e34397793a1f62))
* connect wishlist page to backend API ([5ef9d10](https://github.com/maulairfani/envel/commit/5ef9d10e9b10443801d2a73832af34401563c3f8))
* **core:** implement @envel/core 3-axis ZBB budget engine and analytics ([86bda53](https://github.com/maulairfani/envel/commit/86bda53f8de923b544283a02b28cf4a6a0dc2dce))
* dashboard page with attention alerts, dark mode, and nominal toggle ([2dbe532](https://github.com/maulairfani/envel/commit/2dbe53219cd84ac0a444e575757a0512537f13de))
* **db:** scaffold pnpm monorepo, PostgreSQL 19 compose, and @envel/db with RLS ([648ace6](https://github.com/maulairfani/envel/commit/648ace6376d6a542372e459323a4896b959fdd1e))
* **deploy:** dockerized stack, GHCR CI/CD, per-app .env + pydantic DB URLs ([658b81d](https://github.com/maulairfani/envel/commit/658b81d5ec94c81057cb793c66e67874772275c3))
* **envelopes:** drag-and-drop reorder with cross-group moves ([863e384](https://github.com/maulairfani/envel/commit/863e384b7d8f9ffee8aaf5c28ef49e5a281c9a59))
* **envelopes:** hide archived by default with toggle to show them ([9a7a5a9](https://github.com/maulairfani/envel/commit/9a7a5a9fc1841b80b049bd1d8f004466cc5c45d7))
* **goals:** add wishlist goals with idempotent envelope conversion ([#34](https://github.com/maulairfani/envel/issues/34)) ([#37](https://github.com/maulairfani/envel/issues/37)) ([d6de321](https://github.com/maulairfani/envel/commit/d6de321925485f56715a53e1725b80eb0c98f3bf))
* Google OAuth login for MCP + Google Drive auto-backup ([deaf78b](https://github.com/maulairfani/envel/commit/deaf78b9e1b65a7e999855f7de4ef196a5f9a002))
* kickstart apps/platform — FastAPI dashboard with session auth ([f65fc7e](https://github.com/maulairfani/envel/commit/f65fc7e11b267f91d2447ccb1b57c9702018f450))
* **mcp:** add code mode search and execute ([#35](https://github.com/maulairfani/envel/issues/35)) ([#38](https://github.com/maulairfani/envel/issues/38)) ([a0f17fc](https://github.com/maulairfani/envel/commit/a0f17fc421774a325fe92f1854e533fbd4cf862b))
* **mcp:** add envelopes_view snapshot app and set/add assign mode in plan_action ([cc13e87](https://github.com/maulairfani/envel/commit/cc13e878045063ea649244c3c944d2de1c1d46a1))
* **mcp:** add generative-ui visualize tool + envelope icons, redesign envelopes view and tidy transactions table ([e7924d8](https://github.com/maulairfani/envel/commit/e7924d8932d6dc9ca2b4600c64b8ee1ca6b473d2))
* **mcp:** add interactive transactions_view app and surface balances + ready-to-assign in get_workspace ([9693a16](https://github.com/maulairfani/envel/commit/9693a1646cc99a0249e51ff17fcec312c87cfc01))
* **mcp:** expose tag tools so Claude can tag and query via chat ([85274fa](https://github.com/maulairfani/envel/commit/85274fa3954c39cc6b891e653ece8c0be68a6b80))
* **mcp:** replace query tool with 7 domain tools (get_workspace, account/envelope/group crud, write/read transactions, plan_action) ([6ee7355](https://github.com/maulairfani/envel/commit/6ee7355f601326207f81381a696ab395ccb99cab))
* migrate entire codebase to English + add PRD and sprint plan ([9c79f53](https://github.com/maulairfani/envel/commit/9c79f535baf598c44684ecb86346051565016a17))
* migrate to envel.dev and serve platform at subdomain root ([686e960](https://github.com/maulairfani/envel/commit/686e960ea8b01376dd2d37897b1e40f160245252))
* **onboarding:** add backend setup-progress tracking and sync wizard completion state ([37cc8ab](https://github.com/maulairfani/envel/commit/37cc8abc2863040c0be997b5fdaa7e212153dd1e))
* platform web rebuild with analytics dashboard ([ae82f1e](https://github.com/maulairfani/envel/commit/ae82f1ecd7f15562e1b7f1436bc11595ba83489e))
* **platform:** morning briefing settings card ([5ab63d2](https://github.com/maulairfani/envel/commit/5ab63d2bb414e94901e8d58a4633fd30f1a31b46))
* replace users.json with SQLite + bcrypt auth, add structured logging ([aeefd2d](https://github.com/maulairfani/envel/commit/aeefd2ddbfce2c5d97c9a41738139b91bf4e8a5e))
* **scheduled-payments:** add idempotent plan layer for recurring bills ([#36](https://github.com/maulairfani/envel/issues/36)) ([8464c05](https://github.com/maulairfani/envel/commit/8464c05e821af0c364d8040934e7ac47ae56277d)), closes [#33](https://github.com/maulairfani/envel/issues/33)
* **settings:** tabbed account settings + sidebar polish ([2866802](https://github.com/maulairfani/envel/commit/286680278d5b3a152a3270a8a003fa5003478a36))
* sign up flow end-to-end with provisioning + introspection + Alembic ([31959b6](https://github.com/maulairfani/envel/commit/31959b6fe1b59ad6d2770a9d14228bda64dfc639))
* Sprint 4 - React frontend scaffold + platform backend REST API refactor ([067d12f](https://github.com/maulairfani/envel/commit/067d12f66b4cc9908e1fe55c2c92b5cd2dcf9409))
* Sprint 4 polish + Sprint 5 Dashboard page ([4bedeac](https://github.com/maulairfani/envel/commit/4bedeac4cc594fdd3b8b14a20e18422382dbb7fd))
* Sprint 6 - Budget page + scheduled transactions ([9a0a0e7](https://github.com/maulairfani/envel/commit/9a0a0e784b264bde32f2ee9eac2a54c586e5b8ac))
* Sprint 7 - Transactions page with filters + add transaction form ([a276a16](https://github.com/maulairfani/envel/commit/a276a16f40b2410014d94ae60c1b241bb6640903))
* Sprint 8 - Chat page with LangGraph reasoning agent + OpenRouter ([dcb5e0f](https://github.com/maulairfani/envel/commit/dcb5e0f293d4712ca18c53525fa8b2fc9e61884c))
* SQLite encryption at rest + session security hardening (Sprint 3) ([0a87a4a](https://github.com/maulairfani/envel/commit/0a87a4a08d7e62f9de8316f2c0c80d98bd5b8909))
* **tags:** per-transaction tags with filter, editor, and analytics ([c741976](https://github.com/maulairfani/envel/commit/c7419760dc6531cbef5f111641ad3f066637d306))
* **web:** /api/lg reverse-proxy to LangGraph agent (cookie→bearer, streaming) ([e4d90bd](https://github.com/maulairfani/envel/commit/e4d90bdcb75330886ddcdbb71ecadf4f9d81be12))
* **web:** chat UI — langgraph-sdk useStream via /api/lg, thread sidebar, tool-call + markdown rendering ([fa9406b](https://github.com/maulairfani/envel/commit/fa9406bacdeb529a0ecc8ab5cb6bafa165a98af1))
* **web:** data pages (envelopes/transactions/accounts) via MCP read-path + period picker, multi-select tx filters, memo display & aggregates ([a476b71](https://github.com/maulairfani/envel/commit/a476b710701839aef6f8a50f3f503f92d9995b96))
* **web:** dockerize + CI/CD for chat.envel.dev (standalone image, compose, deploy health-check) ([d9a5018](https://github.com/maulairfani/envel/commit/d9a5018c69d2a13c4529cd683e9aace90f919d9e))
* **web:** implement Envel web dashboard foundation and core views ([05cf972](https://github.com/maulairfani/envel/commit/05cf9725729335f385cb75cb18d10cbaf12db5fa))
* **web:** implement M3 transactions ledger and 3-axis transaction modal ([79567f0](https://github.com/maulairfani/envel/commit/79567f0c4ac7dc9d6c6fb3bcc8a2719d99c6544a))
* **web:** implement M4 accounts modal and settings page ([2ad273e](https://github.com/maulairfani/envel/commit/2ad273e324471101d63fa6d8419c4e44907980a2))
* **web:** implement Milestone 2 Budget & Envelopes feature ([3ef0fed](https://github.com/maulairfani/envel/commit/3ef0fed3aa73dceb7e9cfda4a14dcf2f5b846ee1))
* **web:** native login (server-side OAuth code exchange) + route guard ([007eb54](https://github.com/maulairfani/envel/commit/007eb5415e0df8ea93a4280a9a17a45f476bd232))
* **web:** responsive mobile layout ([#9](https://github.com/maulairfani/envel/issues/9)) ([37e31c9](https://github.com/maulairfani/envel/commit/37e31c9c5eb5220a387cb025aac4661b474a6b9f))
* **web:** scaffold apps/web, design system, auth & app shell (Milestone 1) ([0c44301](https://github.com/maulairfani/envel/commit/0c4430103e49bde30d0c4dda51139ee4659f67d8))
* **web:** scaffold Next.js app + Envel design system (tokens, General Sans, shadcn-style primitives, chat patterns, /styleguide) ([081aedd](https://github.com/maulairfani/envel/commit/081aeddbd0150a23ed6d69dd5159317af6fcaf46))
* **web:** wire Budget, Transactions, Accounts & Settings into router and AppShell ([d1b658e](https://github.com/maulairfani/envel/commit/d1b658e618eee9fe76a60885fb57b7d1a2d8b090))
* **wishlist:** default sort by priority ([5da6992](https://github.com/maulairfani/envel/commit/5da69920d6d50381f8ee34180200f607c79c0676))
* **wishlist:** require icon on new items and render it everywhere ([106ee7c](https://github.com/maulairfani/envel/commit/106ee7c2c9685edbe64e7de305aa4c0ea046c6a3))


### Bug Fixes

* add ResourcesAsTools and PromptsAsTools transforms for Claude.ai compat ([84f34b0](https://github.com/maulairfani/envel/commit/84f34b025b786a0fa2a6c0785b62d512c56aa7f6))
* **agent/web:** account balance adjustment via plan_action + RTA reporting, single AI avatar per turn ([f486a29](https://github.com/maulairfani/envel/commit/f486a29e5179c3866d4c8f46d7232ac825583bdb))
* **api,db:** align Better Auth 1.3 config, .env loading, and add pnpm-lock.yaml ([7c82af6](https://github.com/maulairfani/envel/commit/7c82af6d59edd89ad13ffd881f57008c584e4652))
* **auth:** publish on host 9001 (9000 dipakai Portainer di VM) ([9e89e5b](https://github.com/maulairfani/envel/commit/9e89e5b4946f8c9538a02b2229c51fddd4dc35f6))
* **auth:** use public AS_BASE_URL for Google OAuth redirect; drop inline user indexes ([d4deaea](https://github.com/maulairfani/envel/commit/d4deaea7fe633b1663291e17bddbee9bf08ece9e))
* **ci:** update deploy paths for new server layout ([d8ed6fb](https://github.com/maulairfani/envel/commit/d8ed6fb879736962ce76144a9db852e1352d2c46))
* **docker:** include packages/contracts in API Dockerfile ([1836fb0](https://github.com/maulairfani/envel/commit/1836fb085c0108f95a795ab65a2d51d8ae8efb80))
* **envelopes:** show badge for all 4 target types on envelope row ([0c3d67a](https://github.com/maulairfani/envel/commit/0c3d67a8299a3d8cf3d10d3832c03c5b76eb3ccc))
* **envelopes:** tidy mobile row — target as caption, mask Rp 0, consistent dots ([cbd7837](https://github.com/maulairfani/envel/commit/cbd7837c4c01ba626cdf8f77bdbad4ccf15e80b2))
* **marketing:** mobile responsive layout and nav ([b00b278](https://github.com/maulairfani/envel/commit/b00b278784acddea52cf3a7f5a09120db3afe0b4))
* **mcp:** defer stream close until body flushes & harden .gitignore ([#20](https://github.com/maulairfani/envel/issues/20)) ([c244695](https://github.com/maulairfani/envel/commit/c244695c798311afb69efce0afb4ac327e4fb5aa))
* **mcp:** use RemoteAuthProvider and stateless_http for Claude.ai compatibility ([b647b09](https://github.com/maulairfani/envel/commit/b647b098c67b86961744c2286a30235a28715a99))
* persist OAuth clients and tokens to SQLite, extend TTL to 30 days ([a1a0a5d](https://github.com/maulairfani/envel/commit/a1a0a5dd2abada74fed44e4730a50f2b57222176))
* persist showNominal state across pages ([d1a594c](https://github.com/maulairfani/envel/commit/d1a594cf198d447c119488e9c13b3a7b7a90763c))
* remove finance namespace from apps_mcp mount ([48c1bd3](https://github.com/maulairfani/envel/commit/48c1bd39801e0ad933ed4c0cf5e8986044260b40))
* remove NeedsAttention component, add row borders to transactions ([655b247](https://github.com/maulairfani/envel/commit/655b2479a7fc02d09bf1c854ee83b50d00f3e32a))
* remove unused HardDrive import in app-sidebar ([d2179c8](https://github.com/maulairfani/envel/commit/d2179c82fc1d1aced8c943e5dc16944e531d36c6))
* responsive transaction rows — compact layout on mobile ([7da5ac5](https://github.com/maulairfani/envel/commit/7da5ac583b6dabfb44207835631c25a7d27e229e))
* safe envelope deletion with archive support and transaction guards ([cbeb933](https://github.com/maulairfani/envel/commit/cbeb933a36369c28b6c6f5264637b0a6e9ec9024))
* **schema:** remove default envelope/group seed data that caused deleted envelopes to reappear ([52ba153](https://github.com/maulairfani/envel/commit/52ba153bca229ce09b43d0cb56b0e42087eaef23))
* transaction row layout — envelope icons, separate columns, net daily total ([c43f827](https://github.com/maulairfani/envel/commit/c43f827542582d3ec0fea8bccddabfbc77c9e2cb))
* **transactions:** show destination account name on transfer rows ([6aa3c01](https://github.com/maulairfani/envel/commit/6aa3c01abd3ec5cc31e16ecda061bbd9fed03da2))
* **transactions:** theme-aware envelope/account pills ([af0d936](https://github.com/maulairfani/envel/commit/af0d936642d8f26bca23ec45a99358c612bc2d34))
* **transactions:** use real envelope icon and populate filters from full lists ([c0a9b46](https://github.com/maulairfani/envel/commit/c0a9b46365dc4196c54c95cfa7071e37e29d11ed))
* **ui:** make AmountsVisibleBadge icon-only on mobile ([74fba71](https://github.com/maulairfani/envel/commit/74fba71c904ed12428b847b1deb8c7e6f91ec1da))
* update TemplateResponse calls for Starlette 1.0 compatibility ([9c7a293](https://github.com/maulairfani/envel/commit/9c7a293df1a3e93dedc54c34ae0ecc57599b5410))
* **web:** prevent PeriodPicker from pushing AmountsVisibleBadge off-screen on mobile ([d731388](https://github.com/maulairfani/envel/commit/d731388cb4cb4f7879d2044f7202dddcc643d10b))
* **web:** proxy redirect 500 behind proxy (+ OSS setup & docs) ([#6](https://github.com/maulairfani/envel/issues/6)) ([730939b](https://github.com/maulairfani/envel/commit/730939b60492ca4ad9d85bcde0c2796fc007c25a))
* **web:** relative auth redirects so login/logout/guard work behind the proxy (no more 0.0.0.0:3000) ([cd8b4d4](https://github.com/maulairfani/envel/commit/cd8b4d460a957acea77a58eb71366f01303e4af9))
* **web:** use absolute baseURL for Better Auth client ([19d588b](https://github.com/maulairfani/envel/commit/19d588b7dc32ae967235a37db816eb7e9244db32))
* **web:** use real PNG logo lockup in header ([3e78896](https://github.com/maulairfani/envel/commit/3e788963f91b187252640d084f6d3fd019db8d4c))


### Code Refactoring

* **auth, mcp:** restructure into layered apps with Postgres + Alembic + sign up flow ([8b8b0d6](https://github.com/maulairfani/envel/commit/8b8b0d671848a619f46aeabb69751f1428ec262f))
* convert read-only tools to resources, add prompts, remove quick_add ([383f44e](https://github.com/maulairfani/envel/commit/383f44e83c3eba2bf5f1841beb1ab158b95e86aa))
* migrate from Turso/libsql to local SQLite ([1374cf9](https://github.com/maulairfani/envel/commit/1374cf970c8acce4477e51f4c8cf665c5da4fdd4))
* modularize dashboard, fix design system consistency ([1a18002](https://github.com/maulairfani/envel/commit/1a18002700dc897ec3be5c0b31572b31c7691981))
* move prompts to dedicated prompts/ folder ([e60705c](https://github.com/maulairfani/envel/commit/e60705ca0be68d1f5cc5d185d65710b472c7fdcf))
* multi-user support with per-user Turso DB and API key auth ([35eac4c](https://github.com/maulairfani/envel/commit/35eac4c24bdc8575ffd5741d50506205a5f2c348))
* per-module FastMCP instances, compose in server via _mount() ([7e8f8f7](https://github.com/maulairfani/envel/commit/7e8f8f7f3bed835fa0ff8fa7c2beec0165c85408))
* rename project from Rejeki to Envel ([5bcf587](https://github.com/maulairfani/envel/commit/5bcf58745be93209d69fb1746e99d63a3d1bd229))
* reorder sidebar, rename dashboard to analytics, add accounts placeholder ([ce360f5](https://github.com/maulairfani/envel/commit/ce360f502aab0dd554516b21b3193940a56fbc67))
* restrukturisasi menjadi monorepo ([896213c](https://github.com/maulairfani/envel/commit/896213cdd4a520f1d488c193c6f9133a55a0c78e))
* revert resources back to tools, keep onboarding-status as resource ([7585fea](https://github.com/maulairfani/envel/commit/7585feaa05010d38f3e45ddde5d7534deb97b0b1))


### Documentation

* add contributor and agent guide (AGENTS.md) ([f26fb11](https://github.com/maulairfani/envel/commit/f26fb1175d9a836343683090ba1b9df308285621))
* add Envel v2 architecture and PostgreSQL 19 database specification ([784c4cb](https://github.com/maulairfani/envel/commit/784c4cb1e91e8a707c5d9de6167b896a26468967))
* add VPS deployment guide to README ([8c48ade](https://github.com/maulairfani/envel/commit/8c48adef8a287ffacd4d564821cf7c48c92025b7))
* translate README to English ([cc21bdb](https://github.com/maulairfani/envel/commit/cc21bdba78fabb34f8b27e73460ca7a843f9144f))
* update README and add step-by-step deploy guide ([4c8eab4](https://github.com/maulairfani/envel/commit/4c8eab438269f1738f8945d5ec34c06f6973e4f9))
* update README untuk struktur monorepo baru ([efbb8ab](https://github.com/maulairfani/envel/commit/efbb8abcf0cf212f376f63e3da57b66045b5d967))


### Chores

* add devops/fastapi/docker/PM skills and track .claude config ([55c98ae](https://github.com/maulairfani/envel/commit/55c98ae6b69a3210bd5c8596680050204a7b4b1f))
* add OSS governance files, rewrite README/CLAUDE for AI-first positioning, and make all docs/code/UI English-only ([8afc75a](https://github.com/maulairfani/envel/commit/8afc75abaecb83f1a1a5c9291253eb049bddd98c))
* **ci:** exclude generated CHANGELOG from Biome ([#49](https://github.com/maulairfani/envel/issues/49)) ([30c13a3](https://github.com/maulairfani/envel/commit/30c13a39e86c8a01207983e3f878e53d0cf13d19))
* default MCP mode to code in deployment ([#40](https://github.com/maulairfani/envel/issues/40)) ([5ca387b](https://github.com/maulairfani/envel/commit/5ca387b276c04bbc74fc94c4760d8a121aee14d2))
* **docker,dx:** containerize API with one-shot migrate service and add Makefile ([a1bc995](https://github.com/maulairfani/envel/commit/a1bc99584ae0ea1b4037553322a8864d21d9f624))
* drop Next boilerplate (README, favicon, default svgs) + unused brand source art; add apps/agent/.gitignore ([152d4d8](https://github.com/maulairfani/envel/commit/152d4d89c26cd53c9c590beefc6e185c8d9c02dc))
* drop tracked .agents skills + skills-lock; skills now local in .claude/skills ([69696bf](https://github.com/maulairfani/envel/commit/69696bfc3bf61a9320a80a7458524a59e606c921))
* ignore HANDOFF.md in .gitignore ([dc2b335](https://github.com/maulairfani/envel/commit/dc2b335bbf39ef31fb956f1ed3ed7b14dcdb0ee9))
* merge remote main, keeping platform reset (resolve delete/modify conflicts) ([1cf5f83](https://github.com/maulairfani/envel/commit/1cf5f838502ddd7d4f3e865c260fbea46f6eb379))
* move deploy guide to DEPLOY.md (gitignored) ([e83698c](https://github.com/maulairfani/envel/commit/e83698ca2c1882b53b1181bea7b2583fb6c338a7))
* professionalize OSS setup and refresh README/docs ([e88b2c0](https://github.com/maulairfani/envel/commit/e88b2c049427298d7cc5b9ed481d184c45211c92))
* **release:** wire release-please, app version, and docker tags ([#46](https://github.com/maulairfani/envel/issues/46)) ([48909aa](https://github.com/maulairfani/envel/commit/48909aae80070336cc4539128ff03bd7f8a51896))
* remove evaluation and seed test files ([a5c776c](https://github.com/maulairfani/envel/commit/a5c776c1ccf080c4e591c2591a4727e8cf2fa299))
* remove legacy auth/mcp/platform/marketing apps and drop -new suffix ([aca1876](https://github.com/maulairfani/envel/commit/aca18767d1515dc20395d33ad49e0bc995ff81e5))
* remove unused platform_db.py ([94e66c5](https://github.com/maulairfani/envel/commit/94e66c5c3a9a5d971ecc59925acbe2d58624db26))
* reset all project files for clean rebuild ([#12](https://github.com/maulairfani/envel/issues/12)) ([e360e50](https://github.com/maulairfani/envel/commit/e360e509458ed5d011cad11c62bc45ebfa7b6c34))
* reset platform web to boilerplate for fresh rebuild ([36cc56d](https://github.com/maulairfani/envel/commit/36cc56de9d1b73cfc9868806b408dc8c25ddf102))
* sync requirements.txt to fastmcp, gitignore users.json ([66445eb](https://github.com/maulairfani/envel/commit/66445eb5a4168550b15a1ec4a0f7869031a8aac9))


### Operations & CI/CD

* **backup:** simple automated daily local DB backup ([#32](https://github.com/maulairfani/envel/issues/32)) ([fc857d0](https://github.com/maulairfani/envel/commit/fc857d0aedfa7151a8fb5e7421656bc2168da32d))
* **docker:** optimize envel API/migrate image size and compose build reuse ([#27](https://github.com/maulairfani/envel/issues/27)) ([f700f99](https://github.com/maulairfani/envel/commit/f700f9907c06730d84b5a6e84bdae240ffc758b5))
* release automation, backup runbook & ZBB invariant CLI ([#21](https://github.com/maulairfani/envel/issues/21)) ([0c4abda](https://github.com/maulairfani/envel/commit/0c4abda3c38f4bb3a59c36f4797fa07b5431bdc6))
