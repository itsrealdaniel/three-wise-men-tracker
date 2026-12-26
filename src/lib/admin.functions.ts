import { createServerFn } from "@tanstack/react-start";

// Runs on the server only, so the passcode is never sent to visitors.
export const checkAdminPasscode = createServerFn({ method: "POST" })
  .validator((passcode: unknown) => String(passcode ?? "").slice(0, 200))
  .handler(async ({ data }) => {
    // Keep this inside the handler, which is left out of the code sent to visitors.
    // Setting ADMIN_PASSCODE on the server replaces the built-in passcode.
    const expected = process.env.ADMIN_PASSCODE || "ThreeKings1234";
    return { ok: data === expected };
  });
