# FYP-I Viva Demo Script

- **Accounts:** Use only synthetic `test.*@healthdastaan.local` accounts.

## Demo Sequence (10–12 Minutes)

1. **Patient Onboarding & PHR (Mobile):**
   - Sign in as test patient -> open **Log Vitals** grid -> log weight & height -> show calculated **BMI** tile (`R1`).
   - Open **Emergency ICE Card** (`/phr/ice-card`), toggle a section off, confirm persistence (`R2`).
2. **Doctor Availability & Consultation (Mobile + Web):**
   - Switch test doctor to **Online** -> patient sees doctor under **Available Now** with day/night fee -> patient sends instant request -> doctor accepts -> Jitsi link generated.
3. **Consent & Shared Records (Mobile + Web):**
   - Patient grants read+write consent -> doctor views shared summary on Web (`/doctor/patients`, `/doctor/records`) and adds an observation -> patient sees it in Book of Life timeline and access history.
4. **Organization, Clinic, Front Desk & Affiliations (Web + Admin):**
   - Doctor requests affiliation on `/doctor/settings` -> org admin accepts on `/org/staff` (`R3`).
   - Front desk creates a clinic slot on `/org/schedule` (`R5`), books a patient, marks **Arrived**, and doctor marks **Completed** (`R6`).
   - Org clinical staff uploads a consented document on `/org/audits` (`R4`).
5. **External FHIR API & Platform Admin Control (Admin + CLI):**
   - Run `docs/demo/external-fhir/demo.sh` (get OAuth2 token -> `POST /v1/fhir/Observation` -> `GET /v1/fhir/patients/:id/$everything`).
   - Platform admin suspends the API client in `healthdastaanadmin` (`/organizations`) -> show `/org/nodes` `"Suspended by platform"` and immediate `403 API_CLIENT_SUSPENDED` (`R7`).
   - Show Admin audit log (`"Approved by <name>"`) and category toggles (`/categories`).
