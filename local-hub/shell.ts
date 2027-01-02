/** Without the module path of PowerShell 7, which Windows PowerShell cannot use. It then works out its own. */
export function shellEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => name.toUpperCase() !== "PSMODULEPATH")) as NodeJS.ProcessEnv;
}
