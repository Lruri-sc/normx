/// <reference types="vite/client" />

interface SubPageData {
  sId?: string;
  enabled?: boolean;
  isOnline?: boolean;
  download?: string;
  upload?: string;
  total?: string;
  used?: string;
  remained?: string;
  totalByte?: string | number;
  expire?: string | number;
  /** Seconds from the first connection, while nobody has connected yet. */
  firstUseTerm?: number;
  lastOnline?: string | number;
  subUrl?: string;
  subJsonUrl?: string;
  subClashUrl?: string;
  subFormat?: 'raw' | 'json' | 'clash';
  subTitle?: string;
  subSupportUrl?: string;
  subUpdates?: number;
  links?: string[];
  emails?: string[];
  linkRemarks?: string[];
  datepicker?: 'gregorian' | 'jalalian';
  announce?: string;
  downloadByte?: string | number;
  uploadByte?: string | number;
  usedByte?: string | number;
}

interface Window {
  X_UI_BASE_PATH?: string;
  __SUB_PAGE_DATA__?: SubPageData;
}
