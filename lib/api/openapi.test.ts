/// <reference types="bun" />

import { expect, test } from "bun:test";
import z from "zod";
import openapi from "@/public/openapi.json";
import { apiDocs } from "./qr-docs";
import { qrRequestSchema } from "./qr-schema";

interface ObjectSchema {
  properties: Record<string, { enum?: string[]; type?: string }>;
  required?: string[];
}

const actual = z.toJSONSchema(qrRequestSchema, { io: "input" }) as ObjectSchema;
const documented: ObjectSchema = openapi.components.schemas.QrRequest;

const enumsOf = ({ properties }: Pick<ObjectSchema, "properties">) =>
  Object.fromEntries(
    Object.entries(properties)
      .filter(([, property]) => property.enum)
      .map(([name, property]) => [name, property.enum])
  );

test("openapi.json lists the fields, enums and required fields the API accepts", () => {
  expect(Object.keys(documented.properties).sort()).toEqual(
    Object.keys(actual.properties).sort()
  );
  expect(enumsOf(documented)).toEqual(enumsOf(actual));
  expect(documented.required).toEqual(actual.required);
});

test("the GET docs list the same fields", () => {
  const { optional, required } = apiDocs.request;
  expect(Object.keys(required)).toEqual(actual.required ?? []);
  expect(Object.keys({ ...required, ...optional }).sort()).toEqual(
    Object.keys(actual.properties).sort()
  );
  expect(enumsOf({ properties: optional })).toEqual(enumsOf(actual));
});
