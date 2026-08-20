const phrService = require('../services/phrService');

function getPatientId(req) {
  return req.user ? req.user.patientId : null;
}

// -------------------------------------------------------------
// DASHBOARD
// -------------------------------------------------------------
async function getDashboard(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) {
      return res.status(404).json({ error: 'No patient record linked to current user account.' });
    }
    const data = await phrService.getDashboardData(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// HEALTH VAULT
// -------------------------------------------------------------
async function getVaultSummary(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });
    const data = await phrService.getVaultSummary(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getEmergencyProfile(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });
    const data = await phrService.getEmergencyProfile(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getMedicalHistory(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });
    const data = await phrService.getMedicalHistory(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getAllergies(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });
    const data = await phrService.getAllergies(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getVaccinations(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });
    const data = await phrService.getVaccinations(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getProcedures(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });
    const data = await phrService.getProcedures(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// VITALS
// -------------------------------------------------------------
async function getVitals(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });
    const period = req.query.period || '7d';
    const data = await phrService.getVitals(patientId, period);
    return res.status(200).json({ status: 'success', period, data });
  } catch (error) {
    return next(error);
  }
}

async function logVital(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { code, displayName, valueQuantity, valueUnit, valueString, category, source } = req.body;
    if (!code || !displayName) {
      return res.status(400).json({ error: 'code and displayName are required' });
    }

    const data = await phrService.logVital(patientId, { category, code, displayName, valueQuantity, valueUnit, valueString, source });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// DOCUMENTS & OCR
// -------------------------------------------------------------
async function uploadDocument(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { docType, title, contentUrl, mimeType, ocrExtractedData } = req.body;
    if (!docType || !title) {
      return res.status(400).json({ error: 'docType and title are required' });
    }

    const data = await phrService.uploadDocument(patientId, { docType, title, contentUrl, mimeType, ocrExtractedData });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getDocuments(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getDocuments(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function reviewOcrDocument(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { documentId, status, updatedExtractedData } = req.body;
    if (!documentId) {
      return res.status(400).json({ error: 'documentId is required' });
    }

    const data = await phrService.reviewOcrDocument(patientId, { documentId, status, updatedExtractedData });
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// MEDICATIONS & ADHERENCE
// -------------------------------------------------------------
async function getMedications(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getMedications(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function logMedicationDose(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { medicationRequestId, status, doseGiven, note } = req.body;
    if (!medicationRequestId) {
      return res.status(400).json({ error: 'medicationRequestId is required' });
    }

    const data = await phrService.logMedicationDose(patientId, { medicationRequestId, status, doseGiven, note });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function addMedicationRequest(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { medicationCode, medicationDisplay, dosageText, frequency, route } = req.body;
    if (!medicationDisplay) {
      return res.status(400).json({ error: 'medicationDisplay is required' });
    }

    const data = await phrService.addMedicationRequest(patientId, { medicationCode, medicationDisplay, dosageText, frequency, route });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// MOOD & MENTAL HEALTH
// -------------------------------------------------------------
async function logMood(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { rating, moodTag, note } = req.body;
    if (!rating) {
      return res.status(400).json({ error: 'rating is required (1-5 numeric scale)' });
    }

    const data = await phrService.logMood(patientId, { rating, moodTag, note });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getMoodHistory(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getMoodHistory(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getMentalHealthScreenings(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getMentalHealthScreenings(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function submitScreeningResponse(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { questionnaireCode, answers } = req.body;
    if (!questionnaireCode || !answers) {
      return res.status(400).json({ error: 'questionnaireCode and answers object are required' });
    }

    const data = await phrService.submitScreeningResponse(patientId, { questionnaireCode, answers });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// REMINDERS & ALERTS
// -------------------------------------------------------------
async function getRemindersAndAlerts(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getRemindersAndAlerts(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function createReminder(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { type, scheduledTime, repeatRule, relatedResourceId } = req.body;
    if (!type || !scheduledTime) {
      return res.status(400).json({ error: 'type and scheduledTime are required' });
    }

    const data = await phrService.createReminder(patientId, { type, scheduledTime, repeatRule, relatedResourceId });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function updateReminderStatus(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const reminderId = req.params.id;
    const { status } = req.body;
    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }

    const data = await phrService.updateReminderStatus(patientId, reminderId, status);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// LIFESTYLE & NUTRITION
// -------------------------------------------------------------
async function getLifestyleData(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getLifestyleData(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function logLifestyleItem(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { category, code, displayName, valueQuantity, valueUnit, valueString } = req.body;
    if (!category || !code || !displayName) {
      return res.status(400).json({ error: 'category, code, and displayName are required' });
    }

    const data = await phrService.logLifestyleItem(patientId, { category, code, displayName, valueQuantity, valueUnit, valueString });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

// -------------------------------------------------------------
// PROFILE & CONSENTS
// -------------------------------------------------------------
async function getFullProfile(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getFullProfile(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function grantConsent(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const { scope, granteeOrgId, dataCategories, endDate } = req.body;
    if (!scope) {
      return res.status(400).json({ error: 'scope is required (data-sharing | adr | mental-health)' });
    }

    const data = await phrService.grantConsent(patientId, { scope, granteeOrgId, dataCategories, endDate });
    return res.status(201).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function revokeConsent(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const consentId = req.params.id;
    const data = await phrService.revokeConsent(patientId, consentId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

async function getAuditLog(req, res, next) {
  try {
    const patientId = getPatientId(req);
    if (!patientId) return res.status(404).json({ error: 'Patient record not linked' });

    const data = await phrService.getAuditLog(patientId);
    return res.status(200).json({ status: 'success', data });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getDashboard,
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
