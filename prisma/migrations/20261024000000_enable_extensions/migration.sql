-- Enable PostgreSQL Extensions for HealthDastaan
-- vector: pgvector support for AI embeddings and RAG recommender
CREATE EXTENSION IF NOT EXISTS "vector";

-- pgcrypto: Cryptographic functions and UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
