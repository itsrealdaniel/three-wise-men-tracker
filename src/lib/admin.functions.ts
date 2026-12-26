import { createServerFn } from "@tanstack/react-start";

// Runs on the server only, so the passcode is never sent to visitors.
export const checkAdminPasscode = createServerFn({ method: "POST" })
  .validator((passcode: unknown) => String(passcode ?? "").slice(0, 200))
  .handler(async ({ data }) => {
    const expected = process.env.ADMIN_PASSCODE;
    // With no passcode configured, the simulation stays locked.
    return { ok: Boolean(expected) && data === expected };
  });
