import { sql } from "drizzle-orm";
import type { DbTx } from "@envel/db";
import type { UpdateUserSettingsInput, UserSettingsDto } from "../schemas.js";
import { monthStartDaySchema } from "../schemas.js";

export async function getUserSettings(tx: DbTx): Promise<UserSettingsDto> {
  const rows = await tx.execute<{ month_start_day: number | string }>(sql`
    SELECT month_start_day
    FROM user_settings
    LIMIT 1
  `);

  const row = rows[0];
  return {
    monthStartDay: row ? Number(row.month_start_day) : 1,
  };
}

export async function updateUserSettings(
  tx: DbTx,
  input: UpdateUserSettingsInput,
): Promise<UserSettingsDto> {
  const monthStartDay = monthStartDaySchema.parse(input.monthStartDay);

  const rows = await tx.execute<{ month_start_day: number | string }>(sql`
    INSERT INTO user_settings (user_id, month_start_day)
    VALUES (
      NULLIF(current_setting('app.user_id', true), '')::uuid,
      ${monthStartDay}
    )
    ON CONFLICT (user_id) DO UPDATE
      SET month_start_day = EXCLUDED.month_start_day,
          updated_at = now()
    RETURNING month_start_day
  `);

  const row = rows[0];
  return {
    monthStartDay: row ? Number(row.month_start_day) : 1,
  };
}
