# FHIR R4 Repository Layer

This directory will contain the FHIR R4 (Fast Healthcare Interoperability Resources) data abstraction and persistence layer.

## Architecture Guidelines
- Adhere strictly to the HL7 FHIR Release 4 specification.
- Map FHIR Resources (e.g., `Patient`, `Observation`, `Condition`, `DocumentReference`, `Encounter`) to relational models or validated JSON documents.
- Encapsulate data access within the PHR module repository hierarchy. Other modules must access PHR data strictly via `PhrService`.
- No direct database access or schema leaking across module boundaries.
