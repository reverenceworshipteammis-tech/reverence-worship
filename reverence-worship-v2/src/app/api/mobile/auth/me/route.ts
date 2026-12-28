import { NextResponse } from "next/server";
import { isTransientDatabaseError } from "@/lib/database-retry";
import { getMobileUser, getMobileUserPermissions, mobileUserResponse } from "@/lib/mobile-auth";

export async function GET(request: Request) {
  try {
    const user = await getMobileUser(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    const access = await getMobileUserPermissions(user.id, user.roles);

    return NextResponse.json({ user: mobileUserResponse(user, access) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile session lookup failed.", error);
    return NextResponse.json(
      { message: "Unable to verify your sign-in right now. Please try again shortly." },
      { status: 503 },
    );
  }
}
