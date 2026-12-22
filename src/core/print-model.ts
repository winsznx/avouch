export interface PrintCell {
  text: string;
  manual: boolean;
}

export interface PrintRow {
  cells: PrintCell[];
  blank: boolean;
}

export interface PrintSection {
  label: string;
  columns: string[];
  rows: PrintRow[];
  totalHours: string | null;
}

export interface PrintBlock {
  kind: "comment" | "signature";
  label: string;
  lines: string[];
}

export interface PrintModel {
  title: string;
  practice: boolean;
  header: { label: string; value: string }[];
  sections: PrintSection[];
  attestation: string | null;
  blocks: PrintBlock[];
  footer: string;
  seal: {
    signedLine: string;
    fingerprint: string;
    code: string;
    verifyUrl: string | null;
  } | null;
}
