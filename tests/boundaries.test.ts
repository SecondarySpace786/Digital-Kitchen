import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import ts from "typescript";

const SOURCE_DIRS = ["app", "components", "features", "lib", "services", "hooks", "config"];
const SERVER_ONLY = /^(server-only$|@prisma\/client$|node:|pg$|nodemailer$|bcryptjs$)/;

const sources = SOURCE_DIRS.filter((dir) => existsSync(dir)).flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => path.join(dir, file)),
);

function resolve(from: string, specifier: string) {
  if (!/^(@\/|\.)/.test(specifier)) return specifier;
  const base = specifier.startsWith("@/") ? specifier.slice(2) : path.join(path.dirname(from), specifier);
  const match = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((suffix) => path.normalize(base + suffix))
    .find((file) => existsSync(file) && statSync(file).isFile());
  return match ?? specifier;
}

/** The directive and the imports that survive compilation. */
function parse(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const first = source.statements[0];
  const directive =
    first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) ? first.expression.text : null;
  const imports = source.statements.flatMap((statement) => {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) return [];
    if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) return [];
    if (ts.isExportDeclaration(statement) && statement.isTypeOnly) return [];
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const named = clause?.namedBindings;
      const onlyTypes =
        clause?.isTypeOnly ||
        (!clause?.name && named && ts.isNamedImports(named) && named.elements.length > 0 &&
          named.elements.every((element) => element.isTypeOnly));
      if (onlyTypes) return [];
    }
    return [resolve(file, statement.moduleSpecifier.text)];
  });
  return { directive, imports };
}

const modules = new Map(sources.map((file) => [path.normalize(file), parse(file)]));

test("no client component reaches server-only code", () => {
  const leaks: string[] = [];
  const seen = new Set<string>();
  const visit = (file: string, chain: string[]) => {
    if (SERVER_ONLY.test(file)) return void leaks.push(chain.join(" -> "));
    const found = modules.get(file);
    if (!found || seen.has(file) || found.directive === "use server") return;
    seen.add(file);
    for (const next of found.imports) visit(next, [...chain, next]);
  };
  for (const [file, { directive }] of modules) if (directive === "use client") visit(file, [file]);
  assert.deepEqual(leaks, []);
});

test("database, messaging and service modules are marked server-only", () => {
  const required = [...modules.keys()].filter((file) =>
    /^(services[\\/]|lib[\\/](prisma|whatsapp|email|demo[\\/]sandbox|mail[\\/](index|smtp|resend))\.ts$)/.test(file),
  );
  assert.ok(required.length > 40);
  assert.deepEqual(required.filter((file) => !modules.get(file)!.imports.includes("server-only")), []);
});
