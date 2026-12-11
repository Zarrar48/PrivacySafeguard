declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_HOSTED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
