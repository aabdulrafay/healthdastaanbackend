const pool = require('../db/pool');

/**
 * Seed questionnaires (PHQ-9 and GAD-7) if not present
 */
async function seedQuestionnairesIfEmpty() {
  const check = await pool.query('SELECT count(*) FROM questionnaires');
  if (parseInt(check.rows[0].count, 10) === 0) {
    const phq9Items = [
      { id: 'q1', text: 'Little interest or pleasure in doing things', scale: [0, 1, 2, 3] },
      { id: 'q2', text: 'Feeling down, depressed, or hopeless', scale: [0, 1, 2, 3] },
      { id: 'q3', text: 'Trouble falling or staying asleep, or sleeping too much', scale: [0, 1, 2, 3] },
      { id: 'q4', text: 'Feeling tired or having little energy', scale: [0, 1, 2, 3] },
      { id: 'q5', text: 'Poor appetite or overeating', scale: [0, 1, 2, 3] },
      { id: 'q6', text: 'Feeling bad about yourself — or that you are a failure', scale: [0, 1, 2, 3] },
      { id: 'q7', text: 'Trouble concentrating on things', scale: [0, 1, 2, 3] },
      { id: 'q8', text: 'Moving or speaking so slowly, or being fidgety/restless', scale: [0, 1, 2, 3] },
      { id: 'q9', text: 'Thoughts that you would be better off dead or hurting yourself', scale: [0, 1, 2, 3] },
    ];
    const gad7Items = [
      { id: 'q1', text: 'Feeling nervous, anxious, or on edge', scale: [0, 1, 2, 3] },
      { id: 'q2', text: 'Not being able to stop or control worrying', scale: [0, 1, 2, 3] },
      { id: 'q3', text: 'Worrying too much about different things', scale: [0, 1, 2, 3] },
      { id: 'q4', text: 'Trouble relaxing', scale: [0, 1, 2, 3] },
      { id: 'q5', text: 'Being so restless that it is hard to sit still', scale: [0, 1, 2, 3] },
      { id: 'q6', text: 'Becoming easily annoyed or irritable', scale: [0, 1, 2, 3] },
      { id: 'q7', text: 'Feeling afraid as if something awful might happen', scale: [0, 1, 2, 3] },
    ];

    await pool.query(
      `INSERT INTO questionnaires (code, title, version, item_definitions)
       VALUES 
       ('PHQ-9', 'Patient Health Questionnaire (PHQ-9)', '1.0', $1::jsonb),
       ('GAD-7', 'General Anxiety Disorder (GAD-7)', '1.0', $2::jsonb)
       ON CONFLICT (code) DO NOTHING`,
      [JSON.stringify(phq9Items), JSON.stringify(gad7Items)]
    );
  }
}

// Execute seed check silently
seedQuestionnairesIfEmpty().catch(console.error);

// -------------------------------------------------------------
// DASHBOARD & HOME DOMAIN
// -------------------------------------------------------------
async function getDashboardData(patientId) {
  // Patient details
  const patientRes = await pool.query('SELECT * FROM patients WHERE id = $1', [patientId]);
  const patient = patientRes.rows[0] || null;

  // Next upcoming appointment
  const apptRes = await pool.query(
    `SELECT a.*, p.first_name as practitioner_first, p.last_name as practitioner_last, p.specialty, o.name as org_name
     FROM appointments a
     LEFT JOIN practitioners p ON a.practitioner_id = p.id
     LEFT JOIN organizations o ON a.organization_id = o.id
     WHERE a.patient_id = $1 AND a.slot_start >= NOW() AND a.status IN ('pending', 'confirmed')
     ORDER BY a.slot_start ASC LIMIT 1`,
    [patientId]
  );
  const nextAppointment = apptRes.rows[0] || null;

  // Active meds count and list
  const medsRes = await pool.query(
    `SELECT mr.*, 
       (SELECT status FROM medication_statements ms 
        WHERE ms.medication_request_id = mr.id 
          AND ms.taken_at::date = CURRENT_DATE 
        ORDER BY ms.created_at DESC LIMIT 1) as today_status
     FROM medication_requests mr
     WHERE mr.patient_id = $1 AND mr.status = 'active'`,
    [patientId]
  );

  // Today's latest vitals
  const vitalsCodes = ['8480-6', '8867-4', '29463-7', '2339-0']; // BP, HR, Weight, Glucose
  const vitalsRes = await pool.query(
    `SELECT DISTINCT ON (code) *
     FROM observations
     WHERE patient_id = $1 AND category = 'vital-signs'
     ORDER BY code, effective_datetime DESC`,
    [patientId]
  );

  // Today's mood check-in
  const moodRes = await pool.query(
    `SELECT * FROM observations 
     WHERE patient_id = $1 AND category = 'survey' AND code = 'MOOD_CHECKIN' 
       AND effective_datetime::date = CURRENT_DATE 
     ORDER BY effective_datetime DESC LIMIT 1`,
    [patientId]
  );

  return {
    patient: patient ? {
      firstName: patient.first_name,
      lastName: patient.last_name,
      appPatientId: patient.app_patient_id,
      nationalId: patient.national_id,
    } : null,
    nextAppointment,
    activeMedsCount: medsRes.rows.length,
    medicationsToday: medsRes.rows,
    vitals: vitalsRes.rows,
    moodToday: moodRes.rows[0] || null,
  };
}

// -------------------------------------------------------------
// HEALTH VAULT DOMAIN
// -------------------------------------------------------------
async function getVaultSummary(patientId) {
  const conditions = await pool.query('SELECT count(*) FROM conditions WHERE patient_id = $1 AND clinical_status = \'active\'', [patientId]);
  const meds = await pool.query('SELECT count(*) FROM medication_requests WHERE patient_id = $1 AND status = \'active\'', [patientId]);
  const allergies = await pool.query('SELECT count(*) FROM allergies WHERE patient_id = $1 AND clinical_status = \'active\'', [patientId]);
  const vaccines = await pool.query('SELECT count(*) FROM immunizations WHERE patient_id = $1', [patientId]);
  const procedures = await pool.query('SELECT count(*) FROM procedures WHERE patient_id = $1', [patientId]);
  const docs = await pool.query('SELECT count(*) FROM document_references WHERE patient_id = $1', [patientId]);

  return {
    activeConditionsCount: parseInt(conditions.rows[0].count, 10),
    activeMedsCount: parseInt(meds.rows[0].count, 10),
    allergiesCount: parseInt(allergies.rows[0].count, 10),
    vaccinationsCount: parseInt(vaccines.rows[0].count, 10),
    proceduresCount: parseInt(procedures.rows[0].count, 10),
    documentsCount: parseInt(docs.rows[0].count, 10),
  };
}

async function getEmergencyProfile(patientId) {
  const patientRes = await pool.query('SELECT * FROM patients WHERE id = $1', [patientId]);
  const allergiesRes = await pool.query('SELECT * FROM allergies WHERE patient_id = $1 AND clinical_status = \'active\'', [patientId]);
  const conditionsRes = await pool.query('SELECT * FROM conditions WHERE patient_id = $1 AND clinical_status = \'active\'', [patientId]);
  const contactsRes = await pool.query('SELECT * FROM related_persons WHERE patient_id = $1 AND is_emergency_contact = true ORDER BY priority_order ASC', [patientId]);
  const iceFlagRes = await pool.query('SELECT * FROM flags WHERE patient_id = $1 AND category = \'ice_card\' AND status = \'active\' LIMIT 1', [patientId]);

  return {
    patient: patientRes.rows[0] || null,
    allergies: allergiesRes.rows,
    conditions: conditionsRes.rows,
    emergencyContacts: contactsRes.rows,
    iceFlag: iceFlagRes.rows[0] || null,
  };
}

async function getMedicalHistory(patientId) {
  const res = await pool.query('SELECT * FROM conditions WHERE patient_id = $1 ORDER BY recorded_date DESC', [patientId]);
  return res.rows;
}

async function getAllergies(patientId) {
  const res = await pool.query('SELECT * FROM allergies WHERE patient_id = $1 ORDER BY recorded_date DESC', [patientId]);
  return res.rows;
}

async function getVaccinations(patientId) {
  const res = await pool.query(
    `SELECT i.*, o.name as organization_name 
     FROM immunizations i 
     LEFT JOIN organizations o ON i.performer_org_id = o.id 
     WHERE i.patient_id = $1 ORDER BY i.occurrence_date DESC`,
    [patientId]
  );
  return res.rows;
}

async function getProcedures(patientId) {
  const res = await pool.query(
    `SELECT p.*, pr.first_name as practitioner_first, pr.last_name as practitioner_last 
     FROM procedures p 
     LEFT JOIN practitioners pr ON p.performer_id = pr.id 
     WHERE p.patient_id = $1 ORDER BY p.performed_date DESC`,
    [patientId]
  );
  return res.rows;
}

// -------------------------------------------------------------
// VITALS & BIOMETRICS DOMAIN
// -------------------------------------------------------------
async function getVitals(patientId, period = '7d') {
  let interval = '7 days';
  if (period === '30d') interval = '30 days';
  if (period === '3m') interval = '90 days';

  const res = await pool.query(
    `SELECT * FROM observations 
     WHERE patient_id = $1 AND category = 'vital-signs' 
       AND effective_datetime >= NOW() - INTERVAL '${interval}'
     ORDER BY effective_datetime ASC`,
    [patientId]
  );

  return res.rows;
}

async function logVital(patientId, { category = 'vital-signs', code, displayName, valueQuantity, valueUnit, valueString, source = 'manual_entry' }) {
  const res = await pool.query(
    `INSERT INTO observations (patient_id, category, code, display_name, value_quantity, value_unit, value_string, source, effective_datetime)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     RETURNING *`,
    [patientId, category, code, displayName, valueQuantity, valueUnit, valueString, source]
  );
  return res.rows[0];
}

// -------------------------------------------------------------
// DOCUMENTS & SCAN DOMAIN
// -------------------------------------------------------------
async function uploadDocument(patientId, { docType, title, contentUrl, mimeType, ocrExtractedData }) {
  const res = await pool.query(
    `INSERT INTO document_references (patient_id, doc_type, title, content_url, mime_type, ocr_status, ocr_extracted_data)
     VALUES ($1, $2, $3, $4, $5, 'extracted', $6::jsonb)
     RETURNING *`,
    [patientId, docType, title, contentUrl, mimeType, JSON.stringify(ocrExtractedData || {})]
  );
  return res.rows[0];
}

async function getDocuments(patientId) {
  const res = await pool.query('SELECT * FROM document_references WHERE patient_id = $1 ORDER BY created_at DESC', [patientId]);
  return res.rows;
}

async function reviewOcrDocument(patientId, { documentId, status = 'confirmed', updatedExtractedData }) {
  const res = await pool.query(
    `UPDATE document_references 
     SET ocr_status = $1, ocr_extracted_data = $2::jsonb 
     WHERE id = $3 AND patient_id = $4
     RETURNING *`,
    [status, JSON.stringify(updatedExtractedData || {}), documentId, patientId]
  );
  return res.rows[0];
}

// -------------------------------------------------------------
// MEDICATIONS & ADHERENCE DOMAIN
// -------------------------------------------------------------
async function getMedications(patientId) {
  const requests = await pool.query('SELECT * FROM medication_requests WHERE patient_id = $1 ORDER BY created_at DESC', [patientId]);
  const statements = await pool.query(
    `SELECT * FROM medication_statements 
     WHERE patient_id = $1 AND taken_at >= CURRENT_DATE - INTERVAL '7 days' 
     ORDER BY taken_at DESC`,
    [patientId]
  );

  const totalDoses = statements.rows.length;
  const takenDoses = statements.rows.filter((s) => s.status === 'taken').length;
  const adherenceRate = totalDoses > 0 ? Math.round((takenDoses / totalDoses) * 100) : 100;

  return {
    medications: requests.rows,
    recentDoses: statements.rows,
    compliancePercentage: adherenceRate,
  };
}

async function logMedicationDose(patientId, { medicationRequestId, status = 'taken', doseGiven, note }) {
  const res = await pool.query(
    `INSERT INTO medication_statements (patient_id, medication_request_id, status, dose_given, note, taken_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     RETURNING *`,
    [patientId, medicationRequestId, status, doseGiven, note]
  );
  return res.rows[0];
}

async function addMedicationRequest(patientId, { medicationCode, medicationDisplay, dosageText, frequency, route }) {
  const res = await pool.query(
    `INSERT INTO medication_requests (patient_id, medication_code, medication_display, dosage_text, frequency, route, status, authored_on)
     VALUES ($1, $2, $3, $4, $5, $6, 'active', CURRENT_DATE)
     RETURNING *`,
    [patientId, medicationCode, medicationDisplay, dosageText, frequency, route]
  );
  return res.rows[0];
}

// -------------------------------------------------------------
// MOOD & MENTAL HEALTH DOMAIN
// -------------------------------------------------------------
async function logMood(patientId, { rating, moodTag, note }) {
  const res = await pool.query(
    `INSERT INTO observations (patient_id, category, code, display_name, value_quantity, value_string, effective_datetime)
     VALUES ($1, 'survey', 'MOOD_CHECKIN', 'Mood Check-in', $2, $3, NOW())
     RETURNING *`,
    [patientId, rating, moodTag]
  );
  return res.rows[0];
}

async function getMoodHistory(patientId) {
  const res = await pool.query(
    `SELECT * FROM observations 
     WHERE patient_id = $1 AND category = 'survey' AND code = 'MOOD_CHECKIN' 
     ORDER BY effective_datetime DESC LIMIT 30`,
    [patientId]
  );
  return res.rows;
}

async function getMentalHealthScreenings(patientId) {
  const questionnaires = await pool.query('SELECT * FROM questionnaires ORDER BY code ASC');
  const responses = await pool.query(
    `SELECT qr.*, q.code as questionnaire_code, q.title as questionnaire_title 
     FROM questionnaire_responses qr
     JOIN questionnaires q ON qr.questionnaire_id = q.id
     WHERE qr.patient_id = $1 
     ORDER BY qr.authored_at DESC`,
    [patientId]
  );

  return {
    questionnaires: questionnaires.rows,
    pastResponses: responses.rows,
  };
}

async function submitScreeningResponse(patientId, { questionnaireCode, answers }) {
  const qRes = await pool.query('SELECT * FROM questionnaires WHERE code = $1', [questionnaireCode]);
  if (qRes.rows.length === 0) {
    throw new Error('Questionnaire not found');
  }
  const questionnaire = qRes.rows[0];

  let totalScore = 0;
  if (typeof answers === 'object' && answers !== null) {
    Object.values(answers).forEach((val) => {
      totalScore += parseInt(val, 10) || 0;
    });
  }

  const nextDue = new Date();
  nextDue.setDate(nextDue.getDate() + 14); // 2 weeks repeat cycle

  const insertRes = await pool.query(
    `INSERT INTO questionnaire_responses (patient_id, questionnaire_id, answers, total_score, status, authored_at, next_due_at)
     VALUES ($1, $2, $3::jsonb, $4, 'completed', NOW(), $5)
     RETURNING *`,
    [patientId, questionnaire.id, JSON.stringify(answers), totalScore, nextDue]
  );

  return insertRes.rows[0];
}

// -------------------------------------------------------------
// REMINDERS & ALERTS DOMAIN
// -------------------------------------------------------------
async function getRemindersAndAlerts(patientId) {
  const reminders = await pool.query('SELECT * FROM reminders WHERE patient_id = $1 ORDER BY scheduled_time ASC', [patientId]);
  const alerts = await pool.query('SELECT * FROM alerts WHERE patient_id = $1 AND status = \'active\' ORDER BY created_at DESC', [patientId]);

  return {
    reminders: reminders.rows,
    alerts: alerts.rows,
  };
}

async function createReminder(patientId, { type, scheduledTime, repeatRule, relatedResourceId }) {
  const res = await pool.query(
    `INSERT INTO reminders (patient_id, type, scheduled_time, repeat_rule, related_resource_id, status)
     VALUES ($1, $2, $3, $4, $5, 'pending')
     RETURNING *`,
    [patientId, type, scheduledTime, repeatRule, relatedResourceId]
  );
  return res.rows[0];
}

async function updateReminderStatus(patientId, reminderId, status) {
  const res = await pool.query(
    `UPDATE reminders SET status = $1 WHERE id = $2 AND patient_id = $3 RETURNING *`,
    [status, reminderId, patientId]
  );
  return res.rows[0];
}

// -------------------------------------------------------------
// LIFESTYLE & NUTRITION DOMAIN
// -------------------------------------------------------------
async function getLifestyleData(patientId) {
  const todayObs = await pool.query(
    `SELECT * FROM observations 
     WHERE patient_id = $1 AND category IN ('nutrition', 'vital-signs', 'social-history') 
       AND effective_datetime::date = CURRENT_DATE`,
    [patientId]
  );

  return {
    todayObservations: todayObs.rows,
  };
}

async function logLifestyleItem(patientId, { category, code, displayName, valueQuantity, valueUnit, valueString }) {
  const res = await pool.query(
    `INSERT INTO observations (patient_id, category, code, display_name, value_quantity, value_unit, value_string, effective_datetime)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     RETURNING *`,
    [patientId, category, code, displayName, valueQuantity, valueUnit, valueString]
  );
  return res.rows[0];
}

// -------------------------------------------------------------
// PROFILE, CONSENT & AUDIT DOMAIN
// -------------------------------------------------------------
async function getFullProfile(patientId) {
  const patient = await pool.query('SELECT * FROM patients WHERE id = $1', [patientId]);
  const contacts = await pool.query('SELECT * FROM related_persons WHERE patient_id = $1 ORDER BY priority_order ASC', [patientId]);
  const insurance = await pool.query('SELECT c.*, o.name as payor_name FROM coverage c LEFT JOIN organizations o ON c.payor_org_id = o.id WHERE c.patient_id = $1', [patientId]);
  const consents = await pool.query('SELECT c.*, o.name as grantee_org_name FROM consents c LEFT JOIN organizations o ON c.grantee_org_id = o.id WHERE c.patient_id = $1 AND c.status = \'active\'', [patientId]);

  return {
    patient: patient.rows[0] || null,
    emergencyContacts: contacts.rows,
    insurance: insurance.rows,
    activeConsents: consents.rows,
  };
}

async function grantConsent(patientId, { scope, granteeOrgId, dataCategories, endDate }) {
  const res = await pool.query(
    `INSERT INTO consents (patient_id, scope, grantee_org_id, data_categories, status, start_date, end_date)
     VALUES ($1, $2, $3, $4::text[], 'active', CURRENT_DATE, $5)
     RETURNING *`,
    [patientId, scope, granteeOrgId, dataCategories || [], endDate]
  );
  return res.rows[0];
}

async function revokeConsent(patientId, consentId) {
  const res = await pool.query(
    `UPDATE consents SET status = 'revoked' WHERE id = $1 AND patient_id = $2 RETURNING *`,
    [consentId, patientId]
  );
  return res.rows[0];
}

async function getAuditLog(patientId) {
  const res = await pool.query(
    'SELECT * FROM audit_log WHERE patient_id = $1 ORDER BY occurred_at DESC LIMIT 50',
    [patientId]
  );
  return res.rows;
}

module.exports = {
  getDashboardData,
  getVaultSummary,
  getEmergencyProfile,
  getMedicalHistory,
  getAllergies,
  getVaccinations,
  getProcedures,
  getVitals,
  logVital,
  uploadDocument,
  getDocuments,
  reviewOcrDocument,
  getMedications,
  logMedicationDose,
  addMedicationRequest,
  logMood,
  getMoodHistory,
  getMentalHealthScreenings,
  submitScreeningResponse,
  getRemindersAndAlerts,
  createReminder,
  updateReminderStatus,
  getLifestyleData,
  logLifestyleItem,
  getFullProfile,
  grantConsent,
  revokeConsent,
  getAuditLog,
};
