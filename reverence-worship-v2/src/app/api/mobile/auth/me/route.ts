import { NextResponse } from "next/server";
import { isTransientDatabaseError } from "@/lib/database-retry";
import { getMobileUser, mobileUserResponse } from "@/lib/mobile-auth";

export async function GET(request: Request) {
  try {
    const user = await getMobileUser(request);
    if (!user) return NextResponse.json({ message: "Sign-in is required." }, { status: 401 });

    return NextResponse.json({ user: mobileUserResponse(user) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (!isTransientDatabaseError(error)) console.error("Mobile session lookup failed.", error);
    return NextResponse.json(
      { message: "Unable to verify your sign-in right now. Please try again shortly." },
      { status: 503 },
    );
  }
}
