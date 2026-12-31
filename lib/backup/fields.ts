import { Prisma } from "@prisma/client";
import { z } from "zod";
import { entity, type ModelName, type Row } from "@/lib/backup/registry";

export interface FieldInfo {
  name: string;
  type: string;
  isList: boolean;
  isRequired: boolean;
  isEnum: boolean;
}

const models = Prisma.dmmf.datamodel.models;
const enums = new Map(
  Prisma.dmmf.datamodel.enums.map((e) => [e.name, e.values.map((v) => v.name)])
);

/** Every stored column of a model except the ones the registry excludes. */
export function fieldsOf(model: ModelName): FieldInfo[] {
  const omit = entity(model).omit ?? [];
  return models
    .find((m) => m.name === model)!
    .fields.filter((f) => f.kind !== "object" && !omit.includes(f.name))
    .map((f) => ({
      name: f.name,
      type: f.type,
      isList: f.isList,
      isRequired: f.isRequired,
      isEnum: f.kind === "enum",
    }));
}

export const selectFor = (model: ModelName) =>
  Object.fromEntries(fieldsOf(model).map((f) => [f.name, true]));

/** Converts a database row to plain JSON values without losing decimal precision. */
export function toJsonRow(model: ModelName, row: Row): Row {
  return Object.fromEntries(
    fieldsOf(model).map(({ name }) => {
      const value = row[name];
      if (value instanceof Date) return [name, value.toISOString()];
      if (value instanceof Uint8Array) return [name, Buffer.from(value).toString("base64")];
      if (Prisma.Decimal.isDecimal(value)) return [name, value.toString()];
      return [name, value ?? null];
    })
  );
}

function fieldSchema(field: FieldInfo): z.ZodType {
  const scalar: Record<string, z.ZodType> = {
    String: z.string().max(200_000),
    Int: z.number().int().min(-2_147_483_648).max(2_147_483_647),
    Float: z.number().finite(),
    Boolean: z.boolean(),
    DateTime: z.iso.datetime(),
    Decimal: z.union([z.string().regex(/^-?\d{1,12}(\.\d{1,6})?$/), z.number().finite()]),
    Json: z.json(),
    Bytes: z.base64().max(4_000_000),
  };
  const base = field.isEnum ? z.enum(enums.get(field.type) as [string, ...string[]]) : scalar[field.type];
  if (field.isList) return z.array(base);
  return field.isRequired ? base : base.nullable().optional();
}

const schemas = new Map<ModelName, z.ZodType>();

/** Rows from an uploaded file: unknown columns are dropped, bad values rejected. */
export function rowSchema(model: ModelName): z.ZodType {
  let schema = schemas.get(model);
  if (!schema) {
    schema = z.object(
      // restaurantId always comes from the signed-in workspace, never from the file.
      Object.fromEntries(
        fieldsOf(model).map((f) => [f.name, f.name === "restaurantId" ? z.string().optional() : fieldSchema(f)])
      )
    );
    schemas.set(model, schema);
  }
  return schema;
}

/** Prepares validated JSON values for a Prisma write. */
export function toWriteData(model: ModelName, row: Row, mode: "create" | "update"): Row {
  const data: Row = {};
  for (const field of fieldsOf(model)) {
    if (!(field.name in row)) continue;
    const value = row[field.name];
    if (field.type === "Json" && value === null) {
      if (mode === "update") data[field.name] = Prisma.DbNull;
      continue;
    }
    data[field.name] = field.type === "Bytes" && typeof value === "string" ? Buffer.from(value, "base64") : value;
  }
  return data;
}
