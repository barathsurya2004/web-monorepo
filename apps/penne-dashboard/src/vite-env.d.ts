/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_SHEET_ID?: string;
  readonly VITE_APPS_SCRIPT_URL?: string;
  readonly VITE_USER_NAME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
