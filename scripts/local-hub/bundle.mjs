import { build } from "esbuild";

/** Puts the Local Hub into one file that needs nothing but Node.js. */
export const bundleHub = (outfile) => build({
  entryPoints: ["local-hub/main.ts"], outfile, bundle: true, platform: "node", target: "node22", format: "cjs", alias: { "@": process.cwd() }, conditions: ["react-server"], legalComments: "none", logLevel: "error",
  define: { "process.env.NEXT_PUBLIC_LOCAL_HUB_DOWNLOAD_URL": "undefined" },
});
