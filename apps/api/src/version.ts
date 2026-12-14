/** Version injected at build time (Docker `APP_VERSION` build arg) or provided by the runtime env. */
export const APP_VERSION = process.env.APP_VERSION ?? "0.0.0-dev";
