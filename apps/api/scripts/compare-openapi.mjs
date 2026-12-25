// Compares the generated document with the frozen contract in openapi/baseline.json.
import { readFile } from 'node:fs/promises';

const root = new URL('../../../', import.meta.url);
const [current, baseline] = await Promise.all(
  [process.argv[2] ?? 'apps/api/openapi/openapi.json', 'openapi/baseline.json'].map(async (path) =>
    JSON.parse(await readFile(new URL(path, root), 'utf8')),
  ),
);

/** Known and wanted differences: `[pattern, reason]`. */
const ACCEPTED = [
  [/weekday.*enum/i, 'the old document listed only 1, the API accepts 1 to 7'],
  [
    /^listAuditLogs .*(action|targetType) enum/,
    'refund, reconciliation and old combo actions are gone',
  ],
  [
    /body\.(posterUrl|backdropUrl|trailerUrl|imageUrl) nullable: false -> true$/,
    'the API always accepted null, the old document missed it',
  ],
  [/^getLayoutDraft 200\.data\.draft nullable: false -> true$/, 'null when there is no draft'],
  [/^\w+ param cookie refresh_token\b/, 'each web has its own refresh cookie name'],
];

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const MAX_DEPTH = 12;

function operations(document) {
  const result = new Map();
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of METHODS) {
      const operation = item[method];
      if (operation) {
        result.set(operation.operationId, {
          ...operation,
          route: `${method.toUpperCase()} ${path}`,
          parameters: [...(item.parameters ?? []), ...(operation.parameters ?? [])],
        });
      }
    }
  }
  return result;
}

function resolve(document, value) {
  let schema = value ?? {};
  while (schema.$ref) {
    schema = schema.$ref
      .slice(2)
      .split('/')
      .reduce((node, key) => node[key], document);
  }
  return schema;
}

/** One shape for both generators: `allOf` merged, null out of the type, enums sorted. */
function normalize(document, value) {
  let schema = resolve(document, value);
  let nullable = schema.nullable === true;
  for (const key of ['anyOf', 'oneOf']) {
    const options = schema[key]?.map((option) => resolve(document, option));
    if (!options?.some((option) => option.type === 'null')) continue;
    nullable = true;
    const rest = schema[key].filter((_, index) => options[index].type !== 'null');
    schema = rest.length === 1 ? resolve(document, rest[0]) : { ...schema, [key]: rest };
  }
  if (schema.allOf) {
    const parts = [...schema.allOf, { ...schema, allOf: undefined }].map((part) =>
      normalize(document, part),
    );
    return {
      // Every part must allow null.
      nullable: nullable || parts.every((part) => part.nullable || !part.type),
      type: parts.map((part) => part.type).find(Boolean),
      format: parts.map((part) => part.format).find(Boolean),
      enum: parts.map((part) => part.enum).find(Boolean),
      items: parts.map((part) => part.items).find(Boolean),
      properties: Object.assign({}, ...parts.map((part) => part.properties)),
      required: new Set(parts.flatMap((part) => [...part.required])),
      variants: parts.flatMap((part) => part.variants),
    };
  }
  const types = [schema.type].flat().filter(Boolean);
  const values = schema.enum ?? ('const' in schema ? [schema.const] : undefined);
  return {
    nullable: nullable || types.includes('null') || values?.includes(null) === true,
    type: types.filter((type) => type !== 'null').join('|') || undefined,
    format: schema.format,
    enum: values
      ?.filter((item) => item !== null)
      .map(String)
      .sort()
      .join(','),
    items: schema.items,
    properties: schema.properties ?? {},
    required: new Set(schema.required ?? []),
    variants: schema.anyOf ?? schema.oneOf ?? [],
  };
}

const differences = [];
const report = (text) => differences.push(text);

function compareValue(label, before, after) {
  if (before !== after) report(`${label}: ${before ?? '-'} -> ${after ?? '-'}`);
}

function compareSchema(label, oldSchema, newSchema, depth = 0) {
  if (depth > MAX_DEPTH || (!oldSchema && !newSchema)) return;
  if (!oldSchema || !newSchema) {
    report(`${label}: schema ${oldSchema ? 'missing' : 'added'}`);
    return;
  }
  const before = normalize(baseline, oldSchema);
  const after = normalize(current, newSchema);
  compareValue(`${label} type`, before.type, after.type);
  compareValue(`${label} format`, before.format, after.format);
  compareValue(`${label} nullable`, before.nullable, after.nullable);
  compareValue(`${label} enum`, before.enum, after.enum);
  compareValue(`${label} variants`, before.variants.length, after.variants.length);
  before.variants.forEach((variant, index) => {
    if (after.variants[index]) {
      compareSchema(`${label}<${index}>`, variant, after.variants[index], depth + 1);
    }
  });
  if (before.items || after.items) {
    compareSchema(`${label}[]`, before.items, after.items, depth + 1);
  }
  for (const name of new Set([
    ...Object.keys(before.properties),
    ...Object.keys(after.properties),
  ])) {
    const field = `${label}.${name}`;
    if (!(name in after.properties)) report(`${field}: missing`);
    else if (!(name in before.properties)) report(`${field}: added`);
    else {
      compareValue(`${field} required`, before.required.has(name), after.required.has(name));
      compareSchema(field, before.properties[name], after.properties[name], depth + 1);
    }
  }
}

const parameterMap = (document, operation) =>
  new Map(
    operation.parameters.map((parameter) => {
      const value = resolve(document, parameter);
      return [`${value.in} ${value.name}`, value];
    }),
  );

const jsonSchema = (part) => part?.content?.['application/json']?.schema;
const statusesOf = (operation, success) =>
  Object.keys(operation.responses)
    .filter((status) => status.startsWith('2') === success)
    .sort();

function compareOperation(id, before, after) {
  compareValue(`${id} route`, before.route, after.route);
  compareValue(`${id} tags`, before.tags.join(), (after.tags ?? []).join());
  compareValue(`${id} security`, securityOf(before), securityOf(after));

  const oldParameters = parameterMap(baseline, before);
  const newParameters = parameterMap(current, after);
  for (const name of new Set([...oldParameters.keys(), ...newParameters.keys()])) {
    const label = `${id} param ${name}`;
    const [old, now] = [oldParameters.get(name), newParameters.get(name)];
    if (!old || !now) {
      report(`${label}: ${old ? 'missing' : 'added'}`);
      continue;
    }
    compareValue(`${label} required`, old.required === true, now.required === true);
    compareSchema(label, old.schema, now.schema);
  }

  const [oldBody, newBody] = [before.requestBody, after.requestBody];
  compareValue(`${id} body required`, oldBody?.required === true, newBody?.required === true);
  compareSchema(`${id} body`, jsonSchema(oldBody), jsonSchema(newBody));

  compareValue(`${id} success`, statusesOf(before, true).join(), statusesOf(after, true).join());
  for (const status of statusesOf(before, true)) {
    const [old, now] = [before.responses[status], after.responses[status]];
    if (!now) continue;
    compareSchema(`${id} ${status}`, jsonSchema(old), jsonSchema(now));
    compareValue(
      `${id} ${status} headers`,
      Object.keys(old.headers ?? {}).join(),
      Object.keys(now.headers ?? {}).join(),
    );
  }
  compareValue(`${id} errors`, statusesOf(before, false).join(), statusesOf(after, false).join());
}

const securityOf = (operation) =>
  (operation.security ?? [])
    .map((entry) => Object.keys(entry).join('+') || 'guest')
    .sort()
    .join();

const [oldOperations, newOperations] = [operations(baseline), operations(current)];
for (const [id, before] of oldOperations) {
  const after = newOperations.get(id);
  if (after) compareOperation(id, before, after);
  else report(`${id}: operation missing (${before.route})`);
}
for (const [id, { route }] of newOperations) {
  if (!oldOperations.has(id)) report(`${id}: operation added (${route})`);
}
const codes = (document) => new Set(document.components.schemas.ErrorCode?.enum ?? []);
for (const code of codes(baseline)) {
  if (!codes(current).has(code)) report(`error code ${code}: missing`);
}
for (const code of codes(current)) {
  if (!codes(baseline).has(code)) report(`error code ${code}: added`);
}

const accepted = differences.filter((text) => ACCEPTED.some(([pattern]) => pattern.test(text)));
const unexpected = differences.filter((text) => !accepted.includes(text));
for (const text of accepted) console.log(`accepted  ${text}`);
for (const text of unexpected) console.log(`DIFFERENT ${text}`);
console.log(
  `${newOperations.size} of ${oldOperations.size} operations, ` +
    `${unexpected.length} unexpected and ${accepted.length} accepted differences`,
);
process.exit(unexpected.length > 0 ? 1 : 0);
