/** Course Factory package schema. Version coopr.course/1. */
export const COURSE_SCHEMA = 'coopr.course/1' as const;

export type CourseStatus = 'draft' | 'review' | 'approved' | 'shipped';
export type ImageryView = 'cinematic' | 'tactical';
export type RightsState = 'approved' | 'unresolved' | 'quarantined';
export type CommercialUse = 'approved' | 'pending' | 'denied' | 'not-applicable';

/**
 * `file` resolves under COOPR_MASTERS_DIR. `r2` reserves the same asset id as a
 * Cloudflare R2 object key. `repo` is a delivery file already in the bundle.
 * Nothing in V1 opens a network connection for any scheme.
 */
export type MasterScheme = 'file' | 'r2' | 'repo';

/**
 * V1 delivery is a generated static import inside an app build.
 * The uri is env-independent. A later object store uses the same asset id.
 */
export interface StorageRef {
  /** Relative id. File masters are this path under COOPR_MASTERS_DIR. */
  assetId: string;
  sourceRef: string;
  version: string;
  sha256: string | null;
  scheme: MasterScheme;
  uri: string;
  provisional: boolean;
  note: string;
}

export interface SourceRights {
  id: string;
  role: string;
  attribution: string;
  license: string;
  commercialUse: CommercialUse;
  derivativeRestrictions: string;
  rightsState: RightsState;
  quarantineReason?: string;
  /** Original or master. Not a shipped derivative. */
  storage: StorageRef;
  sha256?: string;
  version?: string;
}

export interface ImageRecord {
  view: ImageryView;
  /** Repo-relative delivery file. V1 bundles this path. */
  file: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  aiGenerated: boolean;
  captureDate: string | null;
  disclosure: string | null;
  provenanceRef: string[];
  storage: StorageRef;
  /** True only for a placeholder that is allowed to repeat. A real hole plate must be unique. */
  sharedPlaceholder?: boolean;
  ai?: AiImportMeta | null;
  /** Human alignment sheet. Engineering does not set result to pass. */
  alignmentReview?: AlignmentReview | null;
  derivedFromSha256?: string | null;
  recipe?: string | null;
}

export interface AiImportMeta {
  tool: string;
  promptId: string;
  generatedOn: string;
  importedBy: string;
  termsRef: string;
  derivedFrom: string[];
}

export interface AlignmentReview {
  by: string | null;
  date: string | null;
  sheetSha256: string | null;
  result: 'pending' | 'pass' | 'fail';
  featureFidelity: 'unreviewed' | 'pass' | 'fail';
}

export interface ControlPoint {
  name: string;
  lat: number;
  lng: number;
  expectedPx: [number, number];
  /** True when this point was used to fit the transform. */
  usedInFit: boolean;
  /**
   * True only when the point was established independently of this image
   * and of the transform under test. Points computed from the affine are not independent.
   */
  independent: boolean;
}

export interface GeorefRecord {
  projection: 'local_equirectangular_affine';
  bindsToImageSha256: string;
  widthPx: number;
  heightPx: number;
  center: { lat: number; lng: number };
  matrix: { m00: number; m01: number; m10: number; m11: number };
  teePx: [number, number];
  greenPx: [number, number];
  controlPoints: ControlPoint[];
  /** Approvals are void when the delivered file's sha256 changes. */
  visualApprovalSha256: string | null;
  geographicApprovalSha256: string | null;
  humanAlignment: boolean;
}

export interface HolePackage {
  hole: number;
  par: number;
  strokeIndex: { default: number; byTee?: Record<string, number> };
  yards: Record<string, number>;
  bearingDeg: number | null;
  elevationFt: number | null;
  lineYd: number | null;
  hazards: { kind: string; side: string; basis: 'card' | 'osm' | 'estimated' }[];
  unverified: string[];
  /** Significant features checked apart from the image transform. */
  featuresVerified: boolean;
  images: Partial<Record<ImageryView, ImageRecord>>;
  georef: GeorefRecord | null;
  gps: { lat: number; lng: number; provenance: string; validated: boolean } | null;
  /** Package facts only. Wind and temperature remain runtime weather inputs. */
  playsLikeInputs: { elevation: boolean; wind: boolean; temperature: boolean };
  /** Measured player samples. Card yardage never satisfies this. */
  playerSampleSize: number | null;
}

export interface TeeRecord {
  key: string;
  name: string;
  /** Printed card total when one exists. Hole digits are not edited to force a match. */
  totalYards: number;
  ratings?: { course: number; slope: number; gender: 'men' | 'women' }[];
}

export interface DocumentedDiscrepancy {
  id: string;
  tee?: string;
  note: string;
}

export interface PlateApproval {
  hole: number;
  view: ImageryView;
  sha256: string;
  gate: 'visual' | 'geographic' | 'alignment';
  score: number | null;
  by: string;
  date: string;
  note: string;
  /** True for the shipped Auburn illustration and High Cedars NAIP plates. */
  baseline: boolean;
}

/** An imported plate that is not the live image. Pending and rejected plates stay here. */
export interface PlateCandidate {
  hole: number;
  view: ImageryView;
  sha256: string;
  state: 'pending' | 'rejected';
  image: ImageRecord;
}

export interface CoursePackage {
  schema: typeof COURSE_SCHEMA;
  id: string;
  aliases: string[];
  name: string;
  locality: string;
  region: string;
  country: string;
  location: { lat: number; lng: number; timezone: string };
  holeCount: 9 | 18;
  par: number;
  tees: TeeRecord[];
  discrepancies: DocumentedDiscrepancy[];
  /** Draft and synthetic courses are never public. */
  public: boolean;
  synthetic: boolean;
  status: CourseStatus;
  version: string;
  /** Hash of the package with version removed. A rebuild with the same hash keeps the version. */
  contentHash: string;
  approval: {
    visual: { score: number | null; approvedBy: string | null; date: string | null; assetSha256: string | null } | null;
    geographic: { approvedBy: string | null; date: string | null; assetSha256: string | null; engineering: boolean; humanAlignment: boolean } | null;
    legal: { commercialUse: CommercialUse; reviewedBy: string | null; date: string | null } | null;
  };
  /** Per plate, keyed by hole, view, gate, and exact sha256. Older approvals stay when a new one is added. */
  plateApprovals: PlateApproval[];
  /** Imports that must not replace a live approved plate. */
  candidates: PlateCandidate[];
  provenance: SourceRights[];
  attribution: { short: string; long: string };
  holes: HolePackage[];
  /**
   * V1 means a new course does not need new gameplay code.
   * It still needs an app rebuild, because delivery is a static bundle.
   */
  delivery: 'bundled-static-v1';
}

export interface CapabilitySet {
  scorecard: boolean;
  cardYardage: boolean;
  manualDistance: boolean;
  cinematic: boolean;
  tactical: boolean;
  gps: boolean;
  geographicOverlays: boolean;
  hazardIntelligence: boolean;
  elevation: boolean;
  playsLike: boolean;
  strategy: boolean;
  personalizedClub: boolean;
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warn';
  scope: string;
  message: string;
}

export const VISUAL_APPROVAL_MIN = 90;
export const COURSE_BYTES_WARN = 20 * 1024 * 1024;
export const COURSE_BYTES_ERROR = 30 * 1024 * 1024;
export const GEO_RESIDUAL_M = 3;
export const GEO_HEADING_DEG = 5;
export const GEO_HOLD_OUT_MIN = 4;
export const AFFINE_TOLERANCE_PX = 0.25;
