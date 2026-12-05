-- DropIndex
DROP INDEX "fhir_resources_json_gin_idx";

-- DropIndex
DROP INDEX "knowledge_chunks_embedding_hnsw_idx";

-- DropIndex
DROP INDEX "patient_embeddings_embedding_hnsw_idx";

-- AlterTable
ALTER TABLE "practitioners" ADD COLUMN     "registration_country" VARCHAR(2) DEFAULT 'PK',
ADD COLUMN     "verified" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "nationality_code" VARCHAR(2);
