import { useState } from 'react';
import { Copy, CheckCircle } from 'lucide-react';
import {
  toDMS, buildMetesAndBounds, buildNarrativeTechnicalDescription,
  computeClosureError, ordinalDay, formatPhilippineDate,
} from '../utils/philippineFormatters';
import { wgs84ToPrs92 } from '../utils/coordinateConversion';
import QualityBanner from './QualityBanner';
import { QualityTier } from '../utils/qualityAssessor';

export interface SurveyReturnsBoundary {
  id: string;
  name: string;
  coordinates: { lat: number; lng: number }[];
  area_sqm: number;
  area_ha: number;
  perimeter_m: number;
  is_main_boundary: boolean;
  land_classification: string | null;
  notes: string | null;
  surveyor_name: string | null;
  surveyed_at: string | null;
}

export interface AdjoiningOwnerEntry {
  line: string;
  name: string;
  description: string;
}

interface CadastralProps {
  lot_no?: string | null;
  block_no?: string | null;
  survey_no?: string | null;
  title_no?: string | null;
  registered_owner?: string | null;
  survey_authority?: string | null;
  adjoining_owners?: AdjoiningOwnerEntry[];
  barangay?: string | null;
  municipality?: string | null;
  province?: string | null;
  island?: string | null;
  land_classification?: string | null;
}

interface Props {
  boundary: SurveyReturnsBoundary;
  projectName: string;
  barangay?: string | null;
  municipality?: string | null;
  province?: string | null;
  island?: string | null;
  surveyorName?: string | null;
  surveyorLicenseNo?: string | null;
  surveyorAddress?: string;
  surveyorPTRNo?: string;
  surveyorTIN?: string;
  lotNo?: string | null;
  blockNo?: string | null;
  surveyNo?: string | null;
  titleNo?: string | null;
  surveyAuthority?: string | null;
  gcpReference?: string;
  adjoiningOwners?: AdjoiningOwnerEntry[];
  surveyMethod?: string;
  equipment?: string;
  qualityTier?: QualityTier | null;
  imageCount?: number;
  cadastral?: CadastralProps;
}

export default function SurveyReturns({
  boundary,
  projectName,
  barangay: barangayProp,
  municipality: municipalityProp,
  province: provinceProp,
  island: islandProp,
  surveyorName: surveyorNameProp,
  surveyorLicenseNo: surveyorLicenseNoProp,
  surveyorAddress = '_____________________________________',
  surveyorPTRNo = '_______________',
  surveyorTIN = '_______________',
  lotNo: lotNoProp,
  blockNo: blockNoProp,
  surveyNo: surveyNoProp,
  titleNo: titleNoProp,
  surveyAuthority: surveyAuthorityProp,
  gcpReference,
  adjoiningOwners: adjoiningOwnersProp,
  surveyMethod = 'UAV Photogrammetric Survey',
  equipment = 'UAV (Multi-rotor), GPS Receiver',
  qualityTier,
  imageCount,
  cadastral,
}: Props) {
  const barangay = barangayProp || cadastral?.barangay || '_______________';
  const municipality = municipalityProp || cadastral?.municipality || '_______________';
  const province = provinceProp || cadastral?.province || '_______________';
  const island = islandProp || cadastral?.island || 'Philippines';
  const surveyorName = surveyorNameProp || '__________________________';
  const surveyorLicenseNo = surveyorLicenseNoProp || 'GE-_______';
  const lotNo = lotNoProp || cadastral?.lot_no;
  const blockNo = blockNoProp || cadastral?.block_no;
  const surveyNo = surveyNoProp || cadastral?.survey_no;
  const titleNo = titleNoProp || cadastral?.title_no;
  const surveyAuthority = surveyAuthorityProp || cadastral?.survey_authority;
  const adjoiningOwners: AdjoiningOwnerEntry[] = adjoiningOwnersProp || cadastral?.adjoining_owners || [];
  const [copied, setCopied] = useState(false);

  const coords = boundary.coordinates;
  const lines = buildMetesAndBounds(coords);
  const closure = computeClosureError(coords);
  const surveyDate = boundary.surveyed_at ? new Date(boundary.surveyed_at) : new Date();
  const dayOrd = ordinalDay(surveyDate.getDate());
  const monthName = surveyDate.toLocaleDateString('en-PH', { month: 'long' });
  const year = surveyDate.getFullYear();

  const narrativeTD = buildNarrativeTechnicalDescription({
    barangay,
    municipality,
    province,
    island,
    coords,
    areaSqm: boundary.area_sqm,
    gcpReference,
  });

  async function copyToClipboard() {
    const text = generateFullText();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }

  function generateFullText(): string {
    let out = '';
    out += 'REPUBLIC OF THE PHILIPPINES\n';
    out += 'DEPARTMENT OF ENVIRONMENT AND NATURAL RESOURCES\n';
    out += 'LAND MANAGEMENT BUREAU\n';
    out += '\n';
    out += 'SURVEY RETURNS\n';
    out += `For: ${projectName}\n`;
    out += `Location: ${barangay}, ${municipality}, ${province}\n`;
    out += `Survey Authority: ${surveyAuthority || '_______________'}\n`;
    out += `Date: ${formatPhilippineDate(surveyDate)}\n`;
    out += '\n─────────────────────────────────────────\n\n';
    out += 'SECTION 1: TECHNICAL DESCRIPTION\n\n';
    out += narrativeTD + '\n';
    out += '\n─────────────────────────────────────────\n\n';
    out += 'SECTION 2: PARCEL DATA SUMMARY\n\n';
    out += `Lot No.:                  ${lotNo || '___________'}\n`;
    out += `Block No.:                ${blockNo || '___________'}\n`;
    out += `Survey No.:               ${surveyNo || '___________'}\n`;
    out += `TCT/OCT No.:              ${titleNo || '___________'}\n`;
    out += `Survey Authority:         ${surveyAuthority || '___________'}\n`;
    out += `Barangay:                 ${barangay}\n`;
    out += `Municipality:             ${municipality}\n`;
    out += `Province:                 ${province}\n`;
    out += `Island:                   ${island}\n`;
    out += '\n─────────────────────────────────────────\n\n';
    out += 'SECTION 3: SURVEY METHODOLOGY\n\n';
    out += `Survey Method:            ${surveyMethod}\n`;
    out += `Equipment Used:           ${equipment}\n`;
    out += `Coordinate System:        PRS92 / WGS84\n`;
    out += `Datum:                    Philippine Reference System 1992\n`;
    out += `Processing Software:      WebODM\n`;
    out += `GCP Reference:            ${gcpReference || 'Not specified'}\n`;
    out += '\n─────────────────────────────────────────\n\n';
    out += 'SECTION 4: CORNER DESCRIPTION TABLE\n\n';
    out += 'Corner | Monument | Easting (m)      | Northing (m)     | Lat (DD)     | Lon (DD)\n';
    out += '-------+----------+-----------------+-----------------+--------------+-------------\n';
    coords.forEach((c, i) => {
      let prs = null;
      try { prs = wgs84ToPrs92(c.lat, c.lng); } catch {}
      out += `${String(i + 1).padStart(6)} | ${'PS'.padEnd(8)} | ${prs ? prs.easting.toFixed(3).padStart(15) : '               '} | ${prs ? prs.northing.toFixed(3).padStart(15) : '               '} | ${c.lat.toFixed(8).padStart(12)} | ${c.lng.toFixed(8).padStart(11)}\n`;
    });
    out += '\n─────────────────────────────────────────\n\n';
    if (adjoiningOwners.length > 0) {
      out += 'SECTION 5: ADJOINING OWNERS / BOUNDARIES\n\n';
      out += 'Line   | Adjoining Owner                    | Description\n';
      out += '-------+-----------------------------------+-------------------\n';
      adjoiningOwners.forEach(ao => {
        out += `${ao.line.padEnd(6)} | ${ao.name.padEnd(34)} | ${ao.description}\n`;
      });
      out += '\n─────────────────────────────────────────\n\n';
    }
    out += 'CERTIFICATION\n\n';
    out += `I, ${surveyorName}, of legal age, Filipino, with office address at ${surveyorAddress},\n`;
    out += `after having been duly sworn to in accordance with law, do hereby depose and say:\n\n`;
    out += `That I am a duly licensed Geodetic Engineer with PRC License No. ${surveyorLicenseNo},\n`;
    out += `That I personally conducted the survey of the above-described parcel of land\n`;
    out += `using ${surveyMethod} on ${formatPhilippineDate(surveyDate)};\n`;
    out += `That the technical description, corner descriptions, and measurements herein\n`;
    out += `are true and correct to the best of my knowledge and belief;\n\n`;
    out += `IN WITNESS WHEREOF, I have hereunto set my hand and seal this ${dayOrd} of ${monthName}, ${year}.\n\n\n`;
    out += `_______________________________\n`;
    out += `${surveyorName}\n`;
    out += `Geodetic Engineer\n`;
    out += `PRC License No. ${surveyorLicenseNo}\n`;
    out += `PTR No. ${surveyorPTRNo}    TIN: ${surveyorTIN}\n`;
    return out;
  }

  const Row = ({ label, value }: { label: string; value: string }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: 8, padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.04)', fontSize: 12 }}>
      <span style={{ color: '#475569', fontWeight: 500 }}>{label}:</span>
      <span style={{ color: '#F1F5F9' }}>{value || '—'}</span>
    </div>
  );

  const SectionHeader = ({ children }: { children: React.ReactNode }) => (
    <div style={{ padding: '8px 16px', background: '#1E3A5F', marginBottom: 12, marginTop: 4 }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: '#93C5FD', letterSpacing: '0.1em', textTransform: 'uppercase' as const }}>{children}</span>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, overflow: 'hidden', background: 'rgba(8,12,18,0.98)' }}>

      {/* Document Header */}
      <div style={{ background: '#0F2744', padding: '20px 24px', borderBottom: '2px solid #1E3A5F' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <div style={{ width: 40, height: 40, border: '2px solid #93C5FD', borderRadius: 6, marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: 8, color: '#93C5FD', textAlign: 'center', lineHeight: 1.2 }}>DENR<br />LOGO</span>
            </div>
            <p style={{ fontSize: 10, color: '#93C5FD', fontWeight: 700, letterSpacing: '0.08em', margin: 0 }}>REPUBLIC OF THE PHILIPPINES</p>
            <p style={{ fontSize: 10, color: '#93C5FD', fontWeight: 600, letterSpacing: '0.05em', margin: '2px 0' }}>DEPARTMENT OF ENVIRONMENT AND NATURAL RESOURCES</p>
            <p style={{ fontSize: 10, color: '#93C5FD', margin: 0 }}>LAND MANAGEMENT BUREAU</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <p style={{ fontSize: 22, fontWeight: 800, color: '#FFFFFF', margin: 0, letterSpacing: '0.05em' }}>SURVEY RETURNS</p>
            <p style={{ fontSize: 12, color: '#93C5FD', marginTop: 4 }}>For: {projectName}</p>
            <p style={{ fontSize: 11, color: '#60A5FA', marginTop: 2 }}>{barangay}, {municipality}, {province}</p>
            {surveyAuthority && <p style={{ fontSize: 10, color: '#475569', marginTop: 2 }}>Survey Authority: {surveyAuthority}</p>}
            <p style={{ fontSize: 10, color: '#475569', marginTop: 2 }}>Date: {formatPhilippineDate(surveyDate)}</p>
          </div>
        </div>
      </div>

      {/* Quality Banner */}
      {(qualityTier || imageCount !== undefined) && (
        <div style={{ padding: '10px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <QualityBanner tier={qualityTier} imageCount={imageCount} />
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 8, padding: '12px 20px', background: 'rgba(15,39,68,0.6)', borderBottom: '1px solid rgba(255,255,255,0.06)', justifyContent: 'flex-end' }}>
        <button
          onClick={copyToClipboard}
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', fontSize: 11, fontWeight: 600, borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', color: copied ? '#34D399' : '#94A3B8', background: copied ? 'rgba(52,211,153,0.08)' : 'transparent', cursor: 'pointer' }}
        >
          {copied ? <CheckCircle style={{ width: 13, height: 13 }} /> : <Copy style={{ width: 13, height: 13 }} />}
          {copied ? 'Copied!' : 'Copy Text'}
        </button>
      </div>

      <div style={{ padding: '0 20px 24px' }}>

        {/* SECTION 1: TECHNICAL DESCRIPTION */}
        <div style={{ marginTop: 20 }}>
          <SectionHeader>Section 1: Technical Description</SectionHeader>
          <div style={{
            background: 'rgba(15,39,68,0.4)',
            border: '1px solid rgba(59,130,246,0.15)',
            borderRadius: 8,
            padding: '16px 20px',
            fontFamily: '"Georgia", serif',
            fontSize: 13,
            lineHeight: 1.8,
            color: '#E2E8F0',
            whiteSpace: 'pre-wrap',
          }}>
            {narrativeTD}
          </div>
        </div>

        {/* SECTION 2: PARCEL DATA SUMMARY */}
        <div style={{ marginTop: 20 }}>
          <SectionHeader>Section 2: Parcel Data Summary</SectionHeader>
          <div style={{ padding: '0 4px' }}>
            <Row label="Lot No." value={lotNo || '___________'} />
            <Row label="Block No." value={blockNo || '___________'} />
            <Row label="Survey No." value={surveyNo || '___________'} />
            <Row label="TCT/OCT No." value={titleNo || '___________'} />
            <Row label="Survey Authority" value={surveyAuthority || '___________'} />
            <Row label="Barangay" value={barangay} />
            <Row label="Municipality/City" value={municipality} />
            <Row label="Province" value={province} />
            <Row label="Island" value={island} />
            <Row label="Land Classification" value={boundary.land_classification || '___________'} />
          </div>
        </div>

        {/* SECTION 3: METHODOLOGY */}
        <div style={{ marginTop: 20 }}>
          <SectionHeader>Section 3: Survey Methodology</SectionHeader>
          <div style={{ padding: '0 4px' }}>
            <Row label="Survey Method" value={surveyMethod} />
            <Row label="Equipment Used" value={equipment} />
            <Row label="Coordinate System" value="PRS92 / WGS84" />
            <Row label="Datum" value="Philippine Reference System 1992" />
            <Row label="GCP Reference" value={gcpReference || 'Not specified'} />
            <Row label="Processing Software" value="WebODM (Open Drone Map)" />
            <Row label="Survey Date" value={formatPhilippineDate(surveyDate)} />
          </div>
        </div>

        {/* SECTION 4: CORNER DESCRIPTION TABLE */}
        <div style={{ marginTop: 20 }}>
          <SectionHeader>Section 4: Corner Description Table</SectionHeader>
          <div style={{ overflowX: 'auto', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr style={{ background: '#0F2744' }}>
                  {['Corner', 'Mon. Type', 'Lat (DD)', 'Lon (DD)', 'Lat (DMS)', 'Lon (DMS)', 'Easting (m)', 'Northing (m)', 'Zone'].map(h => (
                    <th key={h} style={{ padding: '8px 10px', color: '#93C5FD', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'center', whiteSpace: 'nowrap', borderRight: '1px solid rgba(255,255,255,0.06)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {coords.map((c, i) => {
                  let prs = null;
                  try { prs = wgs84ToPrs92(c.lat, c.lng); } catch {}
                  return (
                    <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: i % 2 === 0 ? 'rgba(15,39,68,0.4)' : 'transparent' }}>
                      <td style={{ padding: '6px 10px', textAlign: 'center', color: '#FCD34D', fontWeight: 700, fontFamily: 'monospace', borderRight: '1px solid rgba(255,255,255,0.04)' }}>{i + 1}</td>
                      <td style={{ padding: '6px 10px', textAlign: 'center', color: '#94A3B8', borderRight: '1px solid rgba(255,255,255,0.04)' }}>PS</td>
                      <td style={{ padding: '6px 10px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace', borderRight: '1px solid rgba(255,255,255,0.04)', fontSize: 10 }}>{c.lat.toFixed(8)}</td>
                      <td style={{ padding: '6px 10px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace', borderRight: '1px solid rgba(255,255,255,0.04)', fontSize: 10 }}>{c.lng.toFixed(8)}</td>
                      <td style={{ padding: '6px 10px', textAlign: 'center', color: '#60A5FA', fontFamily: 'monospace', borderRight: '1px solid rgba(255,255,255,0.04)', fontSize: 10 }}>{toDMS(c.lat, true)}</td>
                      <td style={{ padding: '6px 10px', textAlign: 'center', color: '#60A5FA', fontFamily: 'monospace', borderRight: '1px solid rgba(255,255,255,0.04)', fontSize: 10 }}>{toDMS(c.lng, false)}</td>
                      <td style={{ padding: '6px 10px', textAlign: 'right', color: '#34D399', fontFamily: 'monospace', borderRight: '1px solid rgba(255,255,255,0.04)' }}>{prs ? prs.easting.toFixed(3) : '—'}</td>
                      <td style={{ padding: '6px 10px', textAlign: 'right', color: '#34D399', fontFamily: 'monospace', borderRight: '1px solid rgba(255,255,255,0.04)' }}>{prs ? prs.northing.toFixed(3) : '—'}</td>
                      <td style={{ padding: '6px 10px', textAlign: 'center', color: '#475569', fontFamily: 'monospace' }}>{prs ? `Zone ${prs.zone}` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* SECTION 5: ADJOINING OWNERS */}
        {adjoiningOwners.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <SectionHeader>Section 5: Adjoining Owners / Boundaries</SectionHeader>
            <div style={{ overflowX: 'auto', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#0F2744' }}>
                    {['Line', 'Adjoining Owner', 'Description', 'Bearing', 'Distance'].map(h => (
                      <th key={h} style={{ padding: '8px 14px', color: '#93C5FD', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'left' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {adjoiningOwners.map((ao, i) => {
                    const lineIdx = lines.findIndex(l => l.fromPt + '-' + l.toPt === ao.line || l.fromPt === ao.line.split('-')[0]);
                    const lineData = lineIdx >= 0 ? lines[lineIdx] : null;
                    return (
                      <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <td style={{ padding: '7px 14px', color: '#60A5FA', fontFamily: 'monospace', fontWeight: 700 }}>{ao.line}</td>
                        <td style={{ padding: '7px 14px', color: '#F1F5F9' }}>{ao.name}</td>
                        <td style={{ padding: '7px 14px', color: '#94A3B8' }}>{ao.description}</td>
                        <td style={{ padding: '7px 14px', color: '#FCD34D', fontFamily: 'monospace' }}>{lineData?.bearing || '—'}</td>
                        <td style={{ padding: '7px 14px', color: '#34D399', fontFamily: 'monospace' }}>{lineData ? `${lineData.distance.toFixed(3)} m` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SECTION 6: METES AND BOUNDS */}
        <div style={{ marginTop: 20 }}>
          <SectionHeader>Metes and Bounds Table</SectionHeader>
          <div style={{ overflowX: 'auto', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr style={{ background: '#0F2744' }}>
                  {['Station', 'From', 'To', 'Bearing', 'Dist. (m)', 'Lat (DMS)', 'Lon (DMS)'].map(h => (
                    <th key={h} style={{ padding: '8px 12px', color: '#93C5FD', fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'center', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: i % 2 === 0 ? 'rgba(15,39,68,0.3)' : 'transparent' }}>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#FCD34D', fontWeight: 700, fontFamily: 'monospace' }}>{l.station}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#60A5FA', fontFamily: 'monospace' }}>{l.fromPt}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#60A5FA', fontFamily: 'monospace' }}>{l.toPt}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#F1F5F9', fontFamily: 'monospace' }}>{l.bearing}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'right', color: '#34D399', fontFamily: 'monospace' }}>{l.distance.toFixed(3)}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#94A3B8', fontFamily: 'monospace', fontSize: 10 }}>{l.latDMS}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#94A3B8', fontFamily: 'monospace', fontSize: 10 }}>{l.lonDMS}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#0F2744', borderTop: '2px solid #1E3A5F' }}>
                  <td colSpan={4} style={{ padding: '8px 12px', color: '#93C5FD', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase' }}>Totals</td>
                  <td style={{ padding: '8px 12px', textAlign: 'right', color: '#34D399', fontWeight: 700, fontFamily: 'monospace' }}>{boundary.perimeter_m.toFixed(3)} m</td>
                  <td colSpan={2} style={{ padding: '8px 12px', color: '#FCD34D', fontSize: 10 }}>LEC: {closure.ratio}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div style={{ marginTop: 10, padding: '10px 14px', background: 'rgba(15,39,68,0.4)', borderRadius: 8, fontSize: 11, color: '#94A3B8' }}>
            AREA: <strong style={{ color: '#F1F5F9' }}>{boundary.area_sqm.toFixed(2)} SQUARE METERS</strong> or{' '}
            <strong style={{ color: '#34D399' }}>{boundary.area_ha.toFixed(4)} HECTARES</strong>, more or less.{' '}
            LINEAR ERROR OF CLOSURE: <strong style={{ color: '#FCD34D' }}>{closure.ratio}</strong>
          </div>
        </div>

        {/* SECTION 7: CERTIFICATION */}
        <div style={{ marginTop: 24 }}>
          <SectionHeader>Section 6: Certification</SectionHeader>
          <div style={{ padding: '20px', background: 'rgba(15,39,68,0.3)', border: '1px solid rgba(59,130,246,0.15)', borderRadius: 8, fontFamily: '"Georgia", serif' }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9', letterSpacing: '0.08em', marginBottom: 16 }}>CERTIFICATION</p>
            <p style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.9, marginBottom: 12 }}>
              I, <strong>{surveyorName || '__________________________'}</strong>, of legal age, Filipino, with office address at {surveyorAddress},
              after having been duly sworn to in accordance with law, do hereby depose and say:
            </p>
            <p style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.9, marginBottom: 8 }}>
              That I am a duly licensed Geodetic Engineer with PRC License No. <strong>{surveyorLicenseNo || 'GE-_______'}</strong>;
            </p>
            <p style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.9, marginBottom: 8 }}>
              That I personally conducted the survey of the above-described parcel of land using <em>{surveyMethod}</em> on <strong>{formatPhilippineDate(surveyDate)}</strong>;
            </p>
            <p style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.9, marginBottom: 8 }}>
              That the technical description, corner descriptions, and measurements herein are true and correct to the best of my knowledge and belief;
            </p>
            <p style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.9, marginBottom: 8 }}>
              That the original field notes, computations, and sketches are kept in my office and can be presented upon demand;
            </p>
            <p style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.9, marginBottom: 20 }}>
              That I am aware that any false statement herein constitutes perjury and is punishable under the Revised Penal Code.
            </p>
            <p style={{ fontSize: 12, color: '#E2E8F0', lineHeight: 1.9, marginBottom: 24 }}>
              IN WITNESS WHEREOF, I have hereunto set my hand and seal this <strong>{dayOrd}</strong> of <strong>{monthName}</strong>, <strong>{year}</strong> at {municipality || '______________'}, Philippines.
            </p>

            {/* Signature Block */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40, marginTop: 32 }}>
              <div>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.3)', paddingBottom: 4, marginBottom: 6, minHeight: 40 }} />
                <p style={{ fontSize: 12, color: '#F1F5F9', fontWeight: 700, marginBottom: 2 }}>{surveyorName || 'Surveyor Name'}</p>
                <p style={{ fontSize: 11, color: '#94A3B8' }}>Geodetic Engineer</p>
                <p style={{ fontSize: 11, color: '#94A3B8' }}>PRC License No. {surveyorLicenseNo || 'GE-_______'}</p>
                <p style={{ fontSize: 11, color: '#475569' }}>PTR No. {surveyorPTRNo} &nbsp;&nbsp; Date: ___________</p>
                <p style={{ fontSize: 11, color: '#475569' }}>TIN: {surveyorTIN}</p>
              </div>
              <div>
                <p style={{ fontSize: 11, color: '#94A3B8', marginBottom: 4 }}>SUBSCRIBED AND SWORN to before me this {dayOrd} of {monthName}, {year} at {municipality || '______________'}, Philippines, affiant exhibiting to me his/her _________ No. _________ issued at _________ on _________.</p>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.3)', paddingBottom: 4, marginBottom: 6, minHeight: 40 }} />
                <p style={{ fontSize: 11, color: '#94A3B8' }}>Administering Officer</p>
                <p style={{ fontSize: 11, color: '#475569' }}>Position / Title</p>
              </div>
            </div>

            {/* Second row: Verified/Approved */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 40, marginTop: 32 }}>
              <div>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.3)', paddingBottom: 4, marginBottom: 6, minHeight: 36 }} />
                <p style={{ fontSize: 11, color: '#94A3B8' }}>VERIFIED BY:</p>
                <p style={{ fontSize: 11, color: '#475569' }}>Name / GE License No. _______</p>
              </div>
              <div>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.3)', paddingBottom: 4, marginBottom: 6, minHeight: 36 }} />
                <p style={{ fontSize: 11, color: '#94A3B8' }}>APPROVED BY:</p>
                <p style={{ fontSize: 11, color: '#475569' }}>Name / Position _______</p>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
