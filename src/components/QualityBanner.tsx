import { AlertTriangle, CheckCircle, XCircle, Info } from 'lucide-react';
import { QualityTier, assessQuality } from '../utils/qualityAssessor';

interface Props {
  imageCount?: number;
  tier?: QualityTier | null;
  compact?: boolean;
  className?: string;
}

export default function QualityBanner({ imageCount, tier, compact = false, className }: Props) {
  const assessment = imageCount !== undefined
    ? assessQuality(imageCount)
    : tier
      ? assessQuality(tier === 'HIGH' ? 60 : tier === 'STANDARD' ? 30 : tier === 'REDUCED' ? 14 : tier === 'LOW' ? 6 : 1)
      : null;

  if (!assessment) return null;

  const Icon = assessment.tier === 'INSUFFICIENT' || assessment.tier === 'LOW'
    ? XCircle
    : assessment.tier === 'REDUCED'
      ? AlertTriangle
      : assessment.tier === 'STANDARD'
        ? CheckCircle
        : Info;

  if (compact) {
    return (
      <span
        className={className}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.07em',
          padding: '2px 8px',
          borderRadius: 6,
          border: `1px solid ${assessment.colorHex}55`,
          color: assessment.colorHex,
          background: assessment.bgColorRgba,
          whiteSpace: 'nowrap',
        }}
      >
        <Icon style={{ width: 10, height: 10 }} />
        {assessment.label}
      </span>
    );
  }

  return (
    <div
      className={className}
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '10px 14px',
        borderRadius: 10,
        border: `1px solid ${assessment.colorHex}44`,
        background: assessment.bgColorRgba,
      }}
    >
      <Icon style={{ width: 15, height: 15, color: assessment.colorHex, flexShrink: 0, marginTop: 1 }} />
      <div>
        <div style={{ fontSize: 11, fontWeight: 700, color: assessment.colorHex, letterSpacing: '0.08em', marginBottom: 2 }}>
          {assessment.label}
        </div>
        <div style={{ fontSize: 11, color: '#94A3B8', lineHeight: 1.5 }}>
          {assessment.description}
        </div>
        {assessment.warningFlags.length > 0 && (
          <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {assessment.warningFlags.map(flag => (
              <span
                key={flag}
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  padding: '1px 5px',
                  borderRadius: 4,
                  border: `1px solid ${assessment.colorHex}33`,
                  color: assessment.colorHex,
                  background: 'transparent',
                }}
              >
                {flag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
