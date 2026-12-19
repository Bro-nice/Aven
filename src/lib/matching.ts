import type { AgeGroup, AuditLogEntry, Clinician, ConsultationMode, JournalEntry, UserRole } from './types.ts';

export interface ClinicianMatchCriteria {
  query?: string;
  specialization?: string;
  language?: string;
  ageGroup?: AgeGroup | 'all';
  gender?: 'Female' | 'Male' | 'Non-binary' | 'any';
  mode?: ConsultationMode | 'any';
  maxPrice?: number;
  availableNowOnly?: boolean;
  approach?: string;
  studentDiscount?: boolean;
  concerns?: string[];
}

export interface MatchedClinician {
  clinician: Clinician;
  matchScore: number;
  matchReasons: string[];
}

export function matchAndFilterClinicians(
  clinicians: Clinician[],
  criteria: ClinicianMatchCriteria
): MatchedClinician[] {
  // Never show unverified individuals as licensed professionals
  const verifiedOnly = clinicians.filter((c) => c.verificationStatus === 'verified');

  const filtered = verifiedOnly.filter((c) => {
    if (criteria.availableNowOnly && !c.availability.availableNow) return false;
    if (criteria.gender && criteria.gender !== 'any' && c.gender !== criteria.gender) return false;
    if (criteria.mode && criteria.mode !== 'any' && !c.modes.includes(criteria.mode)) return false;
    if (criteria.ageGroup && criteria.ageGroup !== 'all' && !c.ageGroupsServed.includes(criteria.ageGroup)) {
      return false;
    }
    if (criteria.language && criteria.language !== 'All') {
      const langMatch = c.languages.some((l) => l.toLowerCase() === criteria.language!.toLowerCase());
      if (!langMatch) return false;
    }
    if (criteria.specialization && criteria.specialization !== 'All') {
      const specMatch = c.specializations.some((s) =>
        s.toLowerCase().includes(criteria.specialization!.toLowerCase())
      );
      if (!specMatch) return false;
    }
    if (criteria.approach && criteria.approach !== 'All') {
      const appMatch = c.approaches.some((a) =>
        a.toLowerCase().includes(criteria.approach!.toLowerCase())
      );
      if (!appMatch) return false;
    }
    if (criteria.maxPrice !== undefined && criteria.maxPrice > 0) {
      const effectivePrice = criteria.studentDiscount ? c.priceStudent : c.priceStandard;
      const lowestAccessible = c.offersSlidingScale && c.slidingScaleMin ? c.slidingScaleMin : effectivePrice;
      if (lowestAccessible > criteria.maxPrice) return false;
    }
    if (criteria.query && criteria.query.trim()) {
      const q = criteria.query.trim().toLowerCase();
      const haystack = [
        c.name,
        c.category,
        c.city,
        c.bio,
        ...c.specializations,
        ...c.languages,
        ...c.approaches,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const results: MatchedClinician[] = filtered.map((clinician) => {
    const reasons: string[] = [];
    let score = 50;

    if (clinician.availability.availableNow) {
      score += 15;
      reasons.push(`Available now (~${clinician.availability.expectedResponseMinutes} min response)`);
    }

    if (criteria.ageGroup && criteria.ageGroup !== 'all' && clinician.ageGroupsServed.includes(criteria.ageGroup)) {
      score += 15;
      reasons.push(`Experienced with ages ${criteria.ageGroup}`);
    }

    if (criteria.concerns && criteria.concerns.length > 0) {
      const overlapping = clinician.specializations.filter((spec) =>
        criteria.concerns!.some(
          (concern) =>
            spec.toLowerCase().includes(concern.toLowerCase()) ||
            concern.toLowerCase().includes(spec.toLowerCase())
        )
      );
      if (overlapping.length > 0) {
        score += Math.min(20, overlapping.length * 8);
        reasons.push(`Specializes in ${overlapping.slice(0, 2).join(' & ')}`);
      }
    }

    if (criteria.language && criteria.language !== 'All') {
      reasons.push(`Speaks ${criteria.language}`);
    }

    if (criteria.studentDiscount && clinician.priceStudent < clinician.priceStandard) {
      reasons.push(`Student rate available ($${clinician.priceStudent})`);
    } else if (clinician.offersSlidingScale) {
      reasons.push('Offers sliding-scale accessibility');
    }

    if (reasons.length === 0) {
      reasons.push(`Verified ${clinician.category} (${clinician.experienceYears} yrs exp.)`);
    }

    return {
      clinician,
      matchScore: Math.min(99, score),
      matchReasons: reasons.slice(0, 3),
    };
  });

  // Sort transparently by relevance & clinical fit, never by paid promotion
  return results.sort((a, b) => b.matchScore - a.matchScore);
}

export interface AccessDecision {
  allowed: boolean;
  reason: string;
}

export function enforceRecordAccess(params: {
  actorRole: UserRole;
  actorId: string;
  targetPatientId: string;
  authorizedPatientIdsForClinician: string[];
  journalEntry?: JournalEntry;
}): AccessDecision {
  const { actorRole, actorId, targetPatientId, authorizedPatientIdsForClinician, journalEntry } = params;

  if (actorRole === 'patient') {
    if (actorId !== targetPatientId) {
      return {
        allowed: false,
        reason: 'Patients may only access their own personal records.',
      };
    }
    return { allowed: true, reason: 'Owner access granted.' };
  }

  if (actorRole === 'clinician') {
    if (!authorizedPatientIdsForClinician.includes(targetPatientId)) {
      return {
        allowed: false,
        reason: 'No active treatment relationship exists for this patient record.',
      };
    }
    if (journalEntry && !journalEntry.sharedWithClinician) {
      return {
        allowed: false,
        reason: 'This journal reflection is marked Private by the patient.',
      };
    }
    return { allowed: true, reason: 'Authorized treating clinician access granted.' };
  }

  // Platform admins/staff cannot read confidential clinical records or private journals
  return {
    allowed: false,
    reason: 'Administrative roles are restricted from accessing confidential clinical records.',
  };
}

export function createAuditEntry(params: {
  actorRole: UserRole;
  actorId: string;
  action: string;
  resourceType: AuditLogEntry['resourceType'];
  resourceId: string;
  allowed: boolean;
  reason: string;
}): AuditLogEntry {
  return {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...params,
  };
}
