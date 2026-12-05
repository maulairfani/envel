.DEFAULT_GOAL := help

.PHONY: help install up down logs db-up migrate dev dev-web build-web lint format check typecheck test test-unit test-integration reset-db backup

help: ## Show available targets
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

install: ## Install workspace dependencies
	pnpm install

up: ## Start Postgres, run migrations, and start API container
	docker compose up -d --build

down: ## Stop all Docker Compose services
	docker compose down

logs: ## Follow API container logs
	docker compose logs -f api

db-up: ## Start PostgreSQL container
	docker compose up -d postgres

migrate: ## Run database migrations
	pnpm db:migrate

dev: ## Start API in local watch mode
	pnpm dev:api

dev-web: ## Start web dashboard in local dev mode
	pnpm dev:web

build-web: ## Build web dashboard for production
	pnpm build:web

lint: ## Run Biome linter
	pnpm lint

format: ## Format codebase with Biome
	pnpm format

check: ## Run Biome lint & format check
	pnpm check

typecheck: ## Run TypeScript typecheck across all packages
	pnpm typecheck

test: ## Run all tests
	pnpm test

test-unit: ## Run unit tests
	pnpm test:unit

test-integration: ## Run integration tests
	pnpm test:integration

reset-db: ## Destroy database volume and restart fresh PostgreSQL
	docker compose down -v && docker compose up -d postgres

backup: ## Dump PostgreSQL to ./backups (env: BACKUP_DIR, BACKUP_RETENTION_DAYS)
	./scripts/backup.sh
