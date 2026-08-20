const express = require('express');
const router = express.Router();
const phrController = require('../controllers/phrController');
const { authenticateToken } = require('../middleware/auth');

// All PHR feature routes require JWT Access Token authentication
router.use(authenticateToken);

// 1. Dashboard / Home
router.get('/dashboard', phrController.getDashboard);

// 2. Health Vault
router.get('/vault/summary', phrController.getVaultSummary);
router.get('/vault/emergency', phrController.getEmergencyProfile);
router.get('/vault/medical-history', phrController.getMedicalHistory);
router.get('/vault/allergies', phrController.getAllergies);
router.get('/vault/vaccinations', phrController.getVaccinations);
router.get('/vault/procedures', phrController.getProcedures);

// 3. Vitals & Biometrics
router.get('/vitals', phrController.getVitals);
router.post('/vitals', phrController.logVital);

// 4. Scan & Upload Documents
router.post('/documents/upload', phrController.uploadDocument);
router.get('/documents', phrController.getDocuments);
router.post('/documents/ocr/review', phrController.reviewOcrDocument);

// 5. Medications & Adherence
router.get('/medications', phrController.getMedications);
router.post('/medications/log', phrController.logMedicationDose);
router.post('/medications', phrController.addMedicationRequest);

// 6. Mood & Mental Health
router.post('/mood', phrController.logMood);
router.get('/mood/history', phrController.getMoodHistory);
router.get('/mental-health/screenings', phrController.getMentalHealthScreenings);
router.post('/mental-health/screenings', phrController.submitScreeningResponse);

// 7. Reminders & Alerts
router.get('/reminders', phrController.getRemindersAndAlerts);
router.post('/reminders', phrController.createReminder);
router.post('/reminders/:id/status', phrController.updateReminderStatus);

// 8. Lifestyle & Nutrition
router.get('/lifestyle', phrController.getLifestyleData);
router.post('/lifestyle/log', phrController.logLifestyleItem);

// 9. Profile, Consents & Audit
router.get('/profile', phrController.getFullProfile);
router.get('/profile/consents', phrController.getFullProfile);
router.post('/profile/consents', phrController.grantConsent);
router.post('/profile/consents/:id/revoke', phrController.revokeConsent);
router.get('/profile/audit-log', phrController.getAuditLog);

module.exports = router;
