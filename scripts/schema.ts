import { writeFileSync } from "node:fs";
import { schema } from "../src/schema";
const file = "supabase/migrations/20260101000001_questionnaire.sql";
const quote = (s: string) => "'" + s.replaceAll("'", "''") + "'";
writeFileSync(
  file,
  "-- Généré depuis src/schema.ts par npm run schema\ninsert into public.questionnaire_versions(id,titre,version,schema_json) values (" +
    [schema.id, schema.title, schema.version, JSON.stringify(schema)]
      .map(quote)
      .join(",\n") +
    "::jsonb);\n",
);
