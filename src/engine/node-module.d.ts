/* The parity tests load legacy/oracle.cjs with Node's createRequire. tsconfig.app.json does not load Node's types
   (in browser code they would change globals such as setTimeout), so only that one function is declared here.
   With "node" added to the config's types this still compiles: it merges with the real declaration. */
declare module 'node:module' {
  interface OracleRequire {
    /* each test gives the loaded module its own type */
    (id: string): any
    resolve(id: string): string
    cache: Record<string, unknown>
  }
  export function createRequire(path: string | URL): OracleRequire
}
