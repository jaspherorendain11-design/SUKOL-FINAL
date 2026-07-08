export type QualityTier = 'INSUFFICIENT' | 'LOW' | 'REDUCED' | 'STANDARD' | 'HIGH';
export type ConfidenceLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface QualityAssessment {
  tier: QualityTier;
  confidenceLevel: ConfidenceLevel;
  accuracyEstimate: number;
  suitableForLegal: boolean;
  warningFlags: string[];
  canProcess: boolean;
  label: string;
  description: string;
  colorHex: string;
  bgColorRgba: string;
}

export function assessQuality(imageCount: number): QualityAssessment {
  if (imageCount < 3) {
    return {
      tier: 'INSUFFICIENT',
      confidenceLevel: 'LOW',
      accuracyEstimate: 999,
      suitableForLegal: false,
      warningFlags: ['INSUFFICIENT_IMAGES', 'CANNOT_PROCESS'],
      canProcess: false,
      label: 'INSUFFICIENT',
      description: 'Minimum 3 images required for processing.',
      colorHex: '#EF4444',
      bgColorRgba: 'rgba(239,68,68,0.12)',
    };
  }
  if (imageCount < 10) {
    return {
      tier: 'LOW',
      confidenceLevel: 'LOW',
      accuracyEstimate: 4.0,
      suitableForLegal: false,
      warningFlags: ['LOW_IMAGE_COUNT', 'APPROXIMATE_DATA', 'NOT_FOR_LEGAL'],
      canProcess: true,
      label: 'LOW ACCURACY',
      description: `APPROXIMATE DATA ONLY — Not for legal surveys. Est. accuracy: ±3–5 meters. (${imageCount} images)`,
      colorHex: '#F87171',
      bgColorRgba: 'rgba(248,113,113,0.12)',
    };
  }
  if (imageCount < 20) {
    return {
      tier: 'REDUCED',
      confidenceLevel: 'MEDIUM',
      accuracyEstimate: 1.5,
      suitableForLegal: false,
      warningFlags: ['REDUCED_IMAGE_COUNT', 'PRELIMINARY_ONLY'],
      canProcess: true,
      label: 'PRELIMINARY SURVEY',
      description: `PRELIMINARY SURVEY — Verify with ground measurements before legal use. Est. accuracy: ±1–2 meters. (${imageCount} images)`,
      colorHex: '#FBBF24',
      bgColorRgba: 'rgba(251,191,36,0.12)',
    };
  }
  if (imageCount < 50) {
    return {
      tier: 'STANDARD',
      confidenceLevel: 'HIGH',
      accuracyEstimate: 0.5,
      suitableForLegal: true,
      warningFlags: [],
      canProcess: true,
      label: 'STANDARD ACCURACY',
      description: `STANDARD SURVEY — Suitable for most technical purposes. Est. accuracy: ±0.3–1 meter. (${imageCount} images)`,
      colorHex: '#34D399',
      bgColorRgba: 'rgba(52,211,153,0.12)',
    };
  }
  return {
    tier: 'HIGH',
    confidenceLevel: 'HIGH',
    accuracyEstimate: 0.15,
    suitableForLegal: true,
    warningFlags: [],
    canProcess: true,
    label: 'HIGH PRECISION',
    description: `HIGH PRECISION SURVEY — Suitable for cadastral and legal purposes. Est. accuracy: <0.3 meters. (${imageCount} images)`,
    colorHex: '#00D4FF',
    bgColorRgba: 'rgba(0,212,255,0.12)',
  };
}

export function tierFromString(tier: string | null | undefined): QualityTier | null {
  const valid: QualityTier[] = ['INSUFFICIENT', 'LOW', 'REDUCED', 'STANDARD', 'HIGH'];
  if (tier && valid.includes(tier as QualityTier)) return tier as QualityTier;
  return null;
}
