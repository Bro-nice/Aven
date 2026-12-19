import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSlotConflict, isSlotAvailableForClinician, calculateSessionPrice } from './booking';
import { matchAndFilterClinicians, enforceRecordAccess } from './matching';
import { detectCrisisSignals, getHelplineForCountry } from './safety';
import { evaluateSafeguarding, formatNotificationForDisplay } from './safeguarding';
import { SEED_APPOINTMENTS, SEED_CLINICIANS, SEED_JOURNAL_ENTRIES, SEED_NOTIFICATIONS } from './seedData';
import type { Clinician } from './types';

test('double booking prevention detects overlapping slots and ignores cancelled appointments', () => {
  // Existing confirmed appt: clin_maya_lin on 2026-12-18 11:00 for 50 min
  assert.equal(hasSlotConflict(SEED_APPOINTMENTS, 'clin_maya_lin', '2026-12-18', '11:00', 50), true);
  assert.equal(hasSlotConflict(SEED_APPOINTMENTS, 'clin_maya_lin', '2026-12-18', '11:30', 30), true);
  assert.equal(hasSlotConflict(SEED_APPOINTMENTS, 'clin_maya_lin', '2026-12-18', '12:00', 50), false);

  // Exclude self when rescheduling
  assert.equal(hasSlotConflict(SEED_APPOINTMENTS, 'clin_maya_lin', '2026-12-18', '11:00', 50, 'appt_101'), false);

  // Cancelled appointment should free the slot
  const withCancelled = SEED_APPOINTMENTS.map((a) =>
    a.id === 'appt_101' ? { ...a, status: 'cancelled' as const } : a
  );
  assert.equal(hasSlotConflict(withCancelled, 'clin_maya_lin', '2026-12-18', '11:00', 50), false);
});

test('clinician working hours, breaks, and blocked dates are respected', () => {
  const maya = SEED_CLINICIANS[0]; // workingDays 1..6, 9-18, break 13-14
  // Friday 2026-12-18 at 13:00 overlaps break
  const breakCheck = isSlotAvailableForClinician(maya, SEED_APPOINTMENTS, '2026-12-18', '13:00', 50);
  assert.equal(breakCheck.available, false);

  // Sunday 2026-12-20 is not a working day
  const sundayCheck = isSlotAvailableForClinician(maya, SEED_APPOINTMENTS, '2026-12-20', '10:00', 50);
  assert.equal(sundayCheck.available, false);

  // Friday 2026-12-18 at 15:00 is open
  const openCheck = isSlotAvailableForClinician(maya, SEED_APPOINTMENTS, '2026-12-18', '15:00', 50);
  assert.equal(openCheck.available, true);
});

test('unverified clinicians are never returned to patients in matching/discovery', () => {
  const unverified: Clinician = {
    ...SEED_CLINICIANS[0],
    id: 'clin_unverified',
    name: 'Unverified Person',
    verificationStatus: 'pending',
  };
  const results = matchAndFilterClinicians([...SEED_CLINICIANS, unverified], {});
  assert.equal(results.some((r) => r.clinician.id === 'clin_unverified'), false);
});

test('language, specialization, gender, and budget filtering work accurately with reasons', () => {
  const resultsUnder40 = matchAndFilterClinicians(SEED_CLINICIANS, {
    language: 'Spanish',
    gender: 'Male',
    maxPrice: 40,
    studentDiscount: true,
    concerns: ['Academic Pressure'],
  });
  assert.equal(resultsUnder40.length, 2);

  const resultsUnder25 = matchAndFilterClinicians(SEED_CLINICIANS, {
    language: 'Spanish',
    gender: 'Male',
    maxPrice: 25,
    studentDiscount: true,
    concerns: ['Academic Pressure'],
  });
  assert.equal(resultsUnder25.length, 1);
  assert.equal(resultsUnder25[0].clinician.id, 'clin_mateo_silva');
  assert.ok(resultsUnder25[0].matchReasons.length > 0);
});

test('transparent session pricing applies student and sliding-scale rates accurately', () => {
  const maya = SEED_CLINICIANS[0];
  assert.equal(calculateSessionPrice(maya, false, false).finalPrice, 85);
  assert.equal(calculateSessionPrice(maya, true, false).finalPrice, 45);
  assert.equal(calculateSessionPrice(maya, true, true).finalPrice, 25);
});

test('crisis safety detection flags urgent self-harm signals and maps regional helplines', () => {
  const urgent = detectCrisisSignals('I feel completely hopeless and want to kill myself tonight.');
  assert.equal(urgent.triggered, true);
  assert.equal(urgent.severity, 'urgent');

  const normal = detectCrisisSignals('I had a stressful exam today and feel tired.');
  assert.equal(normal.triggered, false);

  assert.equal(getHelplineForCountry('Nepal').crisisNumber, '1166');
  assert.equal(getHelplineForCountry('United States').crisisNumber, '988');
});

test('minor safeguarding enforces guardian consent and discreet device notifications', () => {
  const teen14US = evaluateSafeguarding('13-15', 'United States');
  assert.equal(teen14US.isMinor, true);
  assert.equal(teen14US.requiresGuardianConsent, true);
  assert.equal(teen14US.discreetNotificationsDefault, true);
  assert.equal(teen14US.unmoderatedMessagingBlocked, true);

  const notif = SEED_NOTIFICATIONS[0];
  const discreet = formatNotificationForDisplay(notif, true);
  assert.equal(discreet.title.includes('Maya Lin'), false);
  assert.equal(discreet.body.includes('Maya Lin'), false);
});

test('RBAC prevents unauthorized staff/clinician access and hides private journal entries', () => {
  const privateEntry = SEED_JOURNAL_ENTRIES.find((j) => !j.sharedWithClinician)!;
  const sharedEntry = SEED_JOURNAL_ENTRIES.find((j) => j.sharedWithClinician)!;

  // Treating clinician can read shared entry
  assert.equal(
    enforceRecordAccess({
      actorRole: 'clinician',
      actorId: 'clin_maya_lin',
      targetPatientId: 'patient_chloe',
      authorizedPatientIdsForClinician: ['patient_chloe'],
      journalEntry: sharedEntry,
    }).allowed,
    true
  );

  // Treating clinician CANNOT read private entry
  assert.equal(
    enforceRecordAccess({
      actorRole: 'clinician',
      actorId: 'clin_maya_lin',
      targetPatientId: 'patient_chloe',
      authorizedPatientIdsForClinician: ['patient_chloe'],
      journalEntry: privateEntry,
    }).allowed,
    false
  );

  // Non-treating clinician CANNOT access patient record
  assert.equal(
    enforceRecordAccess({
      actorRole: 'clinician',
      actorId: 'clin_aisha_patel',
      targetPatientId: 'patient_chloe',
      authorizedPatientIdsForClinician: [],
    }).allowed,
    false
  );

  // Admin CANNOT access clinical records
  assert.equal(
    enforceRecordAccess({
      actorRole: 'admin',
      actorId: 'admin_1',
      targetPatientId: 'patient_chloe',
      authorizedPatientIdsForClinician: ['patient_chloe'],
    }).allowed,
    false
  );
});
