import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const response = NextResponse.json({
    success: true,
    message: "Logged out successfully",
  });

  // Clear the contractor and owner session cookies
  response.cookies.set("token", "", { httpOnly: true, maxAge: 0, path: "/" });
  response.cookies.set("owner_token", "", { httpOnly: true, maxAge: 0, path: "/" });

  return response;
}
