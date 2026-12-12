/**
 * One cheap query per recent migration: if it throws, that migration has not been applied to the database.
 * The deploy does not run migrations, so the Admin screen warns when one is missing (`npm run release` applies them first).
 * Add a line here whenever a migration adds a table or column that the code reads.
 */
export const SCHEMA_PROBES: { migration: string; sql: string }[] = [
  { migration: '0041_line_interpreter', sql: 'SELECT line_user_id FROM line_contacts LIMIT 1' },
  { migration: '0042_asi', sql: 'SELECT id FROM asi_references LIMIT 1' },
  { migration: '0043_team_inbox', sql: 'SELECT status, snoozed_until, labels FROM line_contacts LIMIT 1' },
  { migration: '0043_team_inbox', sql: 'SELECT id FROM line_notes LIMIT 1' },
  { migration: '0044_quick_replies', sql: 'SELECT id FROM line_quick_replies LIMIT 1' },
  { migration: '0045_fb_posts', sql: 'SELECT id, status, target_kh FROM fb_posts LIMIT 1' },
  { migration: '0045_fb_posts', sql: 'SELECT id FROM fb_post_photos LIMIT 1' },
];
