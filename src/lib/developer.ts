const DEVELOPER_EMAILS = new Set([
  "nguyenminhphat166@gmail.com",
  "suylathenao@gmail.com",
]);

export function isDeveloperAccount(email?: string | null): boolean {
  if (!email) return false;
  return DEVELOPER_EMAILS.has(email.trim().toLowerCase());
}
