import { NextResponse } from "next/server";
import { createMobileAccessToken, getCurrentUser } from "@/lib/auth";
import { isTransientDatabaseError } from "@/lib/database-retry";
import { getMobileUserPermissions, mobileUserResponse } from "@/lib/mobile-auth";

/**
 * Finishes a Google sign-in that began in the installed web app. Google signs
 * the person into the normal website first; this endpoint then creates the
 * separate, long-lived bearer token used only by the mobile experience.
 */
export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ message: "Google sign-in is required." }, { status: 401 });

    const access = await getMobileUserPermissions(user.id, user.roles);
    return NextResponse.json(
      {
        access_token: createMobileAccessToken(user.id, user.sessionVersion),
        user: mobileUserResponse(user, access),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile Google sign-in failed.", error);
    return NextResponse.json(
      { message: "Unable to finish Google sign-in right now. Please try again shortly." },
      { status: 503 },
    );
  }
}
