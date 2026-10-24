.PHONY: up down logs migrate test reset-db build dev-up dev-down

up:
	docker compose up -d

down:
	docker compose down

logs:
	docker compose logs -f

migrate:
	docker compose exec backend npx prisma migrate deploy

test:
	npm test && npm run test:e2e

reset-db:
	docker compose down -v
	docker compose up -d postgres
	@echo "Waiting for postgres to become healthy..."
	@powershell -Command "Start-Sleep -Seconds 5" 2>nul || sleep 5
	docker compose up -d

build:
	docker compose build

dev-up:
	docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d

dev-down:
	docker compose -f docker-compose.yml -f docker-compose.dev.yml down
