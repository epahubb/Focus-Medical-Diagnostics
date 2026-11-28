declare module 'fflate' {
  export function unzipSync(data: Uint8Array): Record<string, Uint8Array>;
  export function unzip(
    data: Uint8Array,
    callback: (error: Error | null, files: Record<string, Uint8Array>) => void
  ): void;
}
