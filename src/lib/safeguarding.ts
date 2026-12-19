import type { AgeGroup, PlatformNotification } from './types.ts';

export interface SafeguardingPolicy {
  isMinor: boolean;
  requiresGuardianConsent: boolean;
  legalBasisNote: string;
  confidentialityLimits: string[];
  discreetNotificationsDefault: boolean;
  unmoderatedMessagingBlocked: boolean;
}

export function evaluateSafeguarding(ageGroup: AgeGroup, country: string): SafeguardingPolicy {
  const normalizedCountry = (country || 'United States').trim().toLowerCase();

  if (ageGroup === '13-15') {
    const guardianNote =
      normalizedCountry.includes('united kingdom') || normalizedCountry === 'uk'
        ? 'In the UK, Gillick competence assessments apply for under-16 care; Aven requires verified guardian consent or clinician capacity verification before clinical sessions begin.'
        : 'For ages 13–15, Aven requires verified parent or legal guardian consent before starting clinical therapy sessions, while protecting your private reflection journal.';

    return {
      isMinor: true,
      requiresGuardianConsent: true,
      legalBasisNote: guardianNote,
      confidentialityLimits: [
        'Your private journal stays private unless you choose to share it.',
        'Guardians do not receive word-for-word transcripts of therapy conversations by default.',
        'Clinicians must follow mandatory safeguarding laws if there is immediate risk of serious harm to you or someone else, or suspected abuse.',
        'If disclosing to a guardian could put you at risk, clinicians follow safeguarding escalation protocols instead.',
      ],
      discreetNotificationsDefault: true,
      unmoderatedMessagingBlocked: true,
    };
  }

  if (ageGroup === '16-17') {
    const ukOrIndependent =
      normalizedCountry.includes('united kingdom') ||
      normalizedCountry === 'uk' ||
      normalizedCountry.includes('canada');

    return {
      isMinor: true,
      requiresGuardianConsent: !ukOrIndependent,
      legalBasisNote: ukOrIndependent
        ? 'In your selected region, youth aged 16–17 may consent to certain mental health consultations independently subject to clinician assessment, with optional guardian involvement.'
        : 'For ages 16–17, guardian consent rules vary by state/jurisdiction. Aven verifies applicable consent requirements before activating clinical treatment.',
      confidentialityLimits: [
        'Clinicians keep sessions confidential within legal and safeguarding boundaries.',
        'Private reflections remain locked unless you explicitly tap "Share with Clinician".',
        'Confidentiality has legal limits in cases of imminent self-harm, harm to others, or abuse.',
      ],
      discreetNotificationsDefault: true,
      unmoderatedMessagingBlocked: true,
    };
  }

  return {
    isMinor: false,
    requiresGuardianConsent: false,
    legalBasisNote:
      'Adult confidentiality applies. No third party or family member has access to your profile, appointments, or clinical notes without your explicit written consent.',
    confidentialityLimits: [
      'Your personal reflections and session details are protected by strict role-based access control.',
      'Only clinicians with an active care relationship can view clinical notes and shared reflections.',
      'Emergency disclosure applies only where legally mandated to prevent imminent serious harm.',
    ],
    discreetNotificationsDefault: false,
    unmoderatedMessagingBlocked: true,
  };
}

export function formatNotificationForDisplay(
  notification: PlatformNotification,
  discreetMode: boolean
): { title: string; body: string } {
  if (discreetMode) {
    return {
      title: notification.discreetTitle,
      body: notification.discreetBody,
    };
  }
  return {
    title: notification.fullTitle,
    body: notification.fullBody,
  };
}
