# FYP-II Future Work

Items explicitly deferred from FYP-I to FYP-II (not implemented in FYP-I):

1. **AI Mental-Health Triage & Intake (`FR-038..053`, `FR-118..176`):** Conversational AI intake, mood/PHQ-9/GAD-7 trend analytics, and crisis detection engine (currently only a non-network `AiAssistantPreviewScreen` exists behind `ai_assistant_preview`).
2. **RAG Recommendations & Doctor Matching:** Semantic patient-to-practitioner matching and RAG clinical decision support (`PatientEmbedding` / `ai` service).
3. **Practitioner Ratings & Reviews:** Post-consultation patient ratings and review moderation.
4. **Push & In-App Notifications (`FR-113`):** FCM/APNs device push delivery (`NotificationsController` currently stubbed; SMS/email OTP channels are active).
5. **Live Payment Gateway:** Replacing test-mode checkout and mock webhooks (`CR-02-07`) with a licensed Pakistani payment processor (JazzCash / Easypaisa / PayFast).
6. **UX Backlog Deferred from Phase 2:** Admin portal full Urdu/RTL toggle (`UX-08`) and admin sidebar layout redesign (`UX-16`).
