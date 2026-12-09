/** `SET` fragment stamping `users.updated_at`, shared by the repositories writing `users`. */
export const UPDATED_AT = "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
